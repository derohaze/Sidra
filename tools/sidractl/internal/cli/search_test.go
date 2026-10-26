// SPDX-License-Identifier: AGPL-3.0-or-later

package cli

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestQueueSearchReindexUsesAdminAPIKey(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != searchReindexPath {
			t.Errorf("request = %s %s", r.Method, r.URL.Path)
		}
		if got := r.Header.Get("Authorization"); got != "Admin secret" {
			t.Fatalf("authorization = %q", got)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"success":true,"job_id":"123"}`)
	}))
	defer server.Close()

	jobID, err := queueSearchReindex(context.Background(), server.Client(), server.URL, "secret")
	if err != nil || jobID != "123" {
		t.Fatalf("queueSearchReindex() = %q, %v", jobID, err)
	}
}

func TestFollowSearchReindexWaitsForCompletion(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.Method != http.MethodGet || r.URL.Path != searchStatusPath+"123" {
			t.Errorf("request = %s %s", r.Method, r.URL.Path)
		}
		if got := r.Header.Get("Authorization"); got != "Admin secret" {
			t.Errorf("authorization = %q", got)
		}
		w.Header().Set("Content-Type", "application/json")
		if requests == 1 {
			fmt.Fprint(w, `{"status":"in_progress","phase":"users","total":5,"indexed":2}`)
			return
		}
		fmt.Fprint(w, `{"status":"completed","phase":"completed","total":5,"indexed":5}`)
	}))
	defer server.Close()

	var output strings.Builder
	client := server.Client()
	if err := followSearchReindex(context.Background(), client, server.URL, "secret", "123", &output); err != nil {
		t.Fatal(err)
	}
	if requests != 2 || !strings.Contains(output.String(), "users, 2 of 5") || !strings.Contains(output.String(), "completed") {
		t.Fatalf("requests=%d output=%q", requests, output.String())
	}
}

func TestValidateSearchAPIBaseURL(t *testing.T) {
	if err := validateSearchAPIBaseURL("https://user:secret@example.com"); err == nil {
		t.Fatal("expected embedded URL credentials to be rejected")
	}
	if err := validateSearchAPIBaseURL("https://chat.example.com"); err != nil {
		t.Fatalf("valid URL rejected: %v", err)
	}
	if err := validateSearchAPIBaseURL("https://chat.example.com/?token=secret"); err == nil {
		t.Fatal("expected query parameters to be rejected")
	}
	if err := validateSearchAPIBaseURL("http://127.0.0.1:8080"); err != nil {
		t.Fatalf("loopback HTTP URL rejected: %v", err)
	}
	if err := validateSearchAPIBaseURL("http://chat.example.com"); err == nil {
		t.Fatal("expected non-loopback HTTP URL to be rejected")
	}
}
