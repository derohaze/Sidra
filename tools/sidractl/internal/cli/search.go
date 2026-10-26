// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/derohaze/sidra/tools/sidractl/internal/deploy"
)

const (
	searchReindexPath = "/admin/search/indexes/all/refreshes"
	searchStatusPath  = "/admin/search/index-refreshes/"
	searchPoll        = 2 * time.Second
	searchResponseMax = 1 << 20
)

type searchReindexResponse struct {
	JobID string `json:"job_id"`
}

type searchReindexStatus struct {
	Status  string `json:"status"`
	Phase   string `json:"phase"`
	Total   int64  `json:"total"`
	Indexed int64  `json:"indexed"`
	Error   string `json:"error"`
}

func runSearch(deployment deploy.Deployment, args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 || args[0] != "reindex" {
		fmt.Fprintln(stderr, "sidractl: usage: sidractl search reindex [--api-url URL] [--no-wait]")
		return 2
	}
	flags := flag.NewFlagSet("search reindex", flag.ContinueOnError)
	flags.SetOutput(stderr)
	apiURL := flags.String("api-url", "", "SIDRA API base URL (defaults to SIDRA_DOMAIN from .env)")
	noWait := flags.Bool("no-wait", false, "queue the rebuild and return without waiting")
	if err := flags.Parse(args[1:]); err != nil {
		return 2
	}
	if flags.NArg() != 0 {
		fmt.Fprintln(stderr, "sidractl: search reindex does not accept positional arguments")
		return 2
	}
	key := strings.TrimSpace(os.Getenv("SIDRA_ADMIN_API_KEY"))
	if key == "" {
		fmt.Fprintln(stderr, "sidractl: set SIDRA_ADMIN_API_KEY to an admin API key with GUILD_LOOKUP permission")
		return 2
	}
	baseURL := strings.TrimSpace(*apiURL)
	if baseURL == "" {
		env, err := deploy.LoadEnv(deployment.EnvFile)
		if err != nil {
			fmt.Fprintln(stderr, "sidractl: cannot read deployment .env:", err)
			return 1
		}
		domain, err := deploy.NormalizeDomain(env.Value("SIDRA_DOMAIN", ""))
		if err != nil {
			fmt.Fprintln(stderr, "sidractl: SIDRA_DOMAIN:", err)
			return 1
		}
		baseURL = "https://" + domain
	}
	if err := validateSearchAPIBaseURL(baseURL); err != nil {
		fmt.Fprintln(stderr, "sidractl: --api-url:", err)
		return 2
	}
	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	ctx := context.Background()
	jobID, err := queueSearchReindex(ctx, client, baseURL, key)
	if err != nil {
		fmt.Fprintln(stderr, "sidractl: could not queue search rebuild:", err)
		return 1
	}
	if *noWait {
		fmt.Fprintf(stdout, "Queued search rebuild %s. Run sidractl search reindex to follow it.\n", jobID)
		return 0
	}
	if err := followSearchReindex(ctx, client, baseURL, key, jobID, stdout); err != nil {
		fmt.Fprintln(stderr, "sidractl:", err)
		return 1
	}
	return 0
}

func validateSearchAPIBaseURL(raw string) error {
	parsed, err := url.Parse(strings.TrimRight(raw, "/"))
	if err != nil || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return errors.New("must be a URL without embedded credentials, query parameters, or fragments")
	}
	switch strings.ToLower(parsed.Scheme) {
	case "https":
		return nil
	case "http":
		if isLoopbackSearchHost(parsed.Hostname()) {
			return nil
		}
	}
	return errors.New("must use HTTPS, except for HTTP loopback URLs")
}

func isLoopbackSearchHost(host string) bool {
	host = strings.TrimSuffix(strings.ToLower(host), ".")
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return true
	}
	address := net.ParseIP(host)
	return address != nil && address.IsLoopback()
}

func queueSearchReindex(ctx context.Context, client *http.Client, baseURL, key string) (string, error) {
	var response searchReindexResponse
	if err := callSearchAPI(ctx, client, http.MethodPost, baseURL, searchReindexPath, key, strings.NewReader("{}"), &response); err != nil {
		return "", err
	}
	if response.JobID == "" {
		return "", errors.New("API response did not include a job ID")
	}
	return response.JobID, nil
}

func followSearchReindex(ctx context.Context, client *http.Client, baseURL, key, jobID string, stdout io.Writer) error {
	ticker := time.NewTicker(searchPoll)
	defer ticker.Stop()
	lastProgress := ""
	for {
		var status searchReindexStatus
		path := searchStatusPath + url.PathEscape(jobID)
		if err := callSearchAPI(ctx, client, http.MethodGet, baseURL, path, key, nil, &status); err != nil {
			return fmt.Errorf("could not read rebuild status: %w", err)
		}
		switch status.Status {
		case "completed":
			fmt.Fprintln(stdout, "Search rebuild completed.")
			return nil
		case "failed":
			if status.Error == "" {
				return errors.New("search rebuild failed; check the worker logs")
			}
			return fmt.Errorf("search rebuild failed: %s", status.Error)
		case "not_found":
			return errors.New("search rebuild status expired; run sidractl search reindex again")
		case "in_progress":
			// Continue polling until the worker reports a terminal state.
		default:
			return fmt.Errorf("unexpected search rebuild status %q", status.Status)
		}
		progress := fmt.Sprintf("Search rebuild: %s, %d of %d", status.Phase, status.Indexed, status.Total)
		if progress != lastProgress {
			fmt.Fprintln(stdout, progress)
			lastProgress = progress
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

func callSearchAPI(
	ctx context.Context,
	client *http.Client,
	method, baseURL, path, key string,
	body io.Reader,
	response any,
) error {
	request, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(baseURL, "/")+path, body)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+key)
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	request.Header.Set("Accept", "application/json")
	result, err := client.Do(request)
	if err != nil {
		return err
	}
	defer result.Body.Close()
	if result.StatusCode < http.StatusOK || result.StatusCode >= http.StatusMultipleChoices {
		return fmt.Errorf("API returned HTTP %d", result.StatusCode)
	}
	decoder := json.NewDecoder(io.LimitReader(result.Body, searchResponseMax))
	if err := decoder.Decode(response); err != nil {
		return fmt.Errorf("invalid API response: %w", err)
	}
	return nil
}
