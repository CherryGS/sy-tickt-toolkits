// Run from a checkout of siyuan-note/bazaar so validation uses its own Go module.
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/siyuan-note/bazaar/rules"
)

func read(path string) []byte {
	data, err := os.ReadFile(path)
	if err != nil {
		log.Fatal(err)
	}
	return data
}

func main() {
	if len(os.Args) != 4 {
		log.Fatal("expected unpacked directory, ZIP and owner/repo")
	}
	input := rules.Input{
		Type:          rules.TypePlugin,
		PackageRoot:   os.Args[1],
		ZipData:       read(os.Args[2]),
		OwnerRepo:     os.Args[3],
		OccupiedNames: map[string]struct{}{},
	}
	for _, kind := range []string{"plugins", "icons", "themes", "templates", "widgets"} {
		var index struct {
			Repos []struct {
				URL     string
				Package struct{ Name, Version string }
			}
		}
		if err := json.Unmarshal(read("stage/"+kind+".json"), &index); err != nil {
			log.Fatal(err)
		}
		for _, repo := range index.Repos {
			owner, _, _ := strings.Cut(repo.URL, "@")
			if kind == "plugins" && strings.EqualFold(owner, input.OwnerRepo) {
				input.OldName, input.OldVersion = repo.Package.Name, repo.Package.Version
			}
			input.OccupiedNames[strings.ToLower(repo.Package.Name)] = struct{}{}
		}
	}
	result := rules.Check(input)
	for _, issue := range result.Issues {
		fmt.Fprintln(os.Stderr, issue.MessageEn)
	}
	if !result.OK {
		os.Exit(1)
	}
	fmt.Println("SiYuan marketplace checks passed for", input.OwnerRepo)
}
