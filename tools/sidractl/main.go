// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"os"

	"github.com/derohaze/sidra/tools/sidractl/internal/cli"
)

func main() {
	os.Exit(cli.Run(os.Args[1:], os.Stdout, os.Stderr))
}
