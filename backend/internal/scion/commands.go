package scion

import (
	"strings"
	"unicode/utf8"
)

// Supported slash commands in work item comments.
const (
	CmdImplement = "implement"
	CmdReview    = "review"
	CmdFix       = "fix"
	CmdPlan      = "plan"
	CmdAsk       = "ask"
	CmdStop      = "stop"
)

// ParsedCommand represents the result of parsing a work item comment for a leading Scion slash command.
type ParsedCommand struct {
	IsCommand    bool   `json:"is_command"`
	Command      string `json:"command,omitempty"`
	Instructions string `json:"instructions,omitempty"`
	TargetAgent  string `json:"target_agent,omitempty"`
	NewAgent     bool   `json:"new_agent,omitempty"`
	Harness      string `json:"harness,omitempty"`
	Model        string `json:"model,omitempty"`
	RepoURL      string `json:"repo_url,omitempty"`
	BaseBranch   string `json:"base_branch,omitempty"`
	StopAll      bool   `json:"stop_all,omitempty"`
	// AutoAgent is set by `--agent auto`: reuse the bound agent or an existing Hub agent before creating one.
	AutoAgent bool `json:"auto_agent,omitempty"`
}

// AutoAgentKeyword is the `--agent` value requesting automatic agent selection.
const AutoAgentKeyword = "auto"

// IsAutoAgent reports whether ref is the `auto` agent keyword (case-insensitive).
func IsAutoAgent(ref string) bool {
	return strings.EqualFold(strings.TrimSpace(ref), AutoAgentKeyword)
}

var knownFlags = []string{"--new", "--all", "--agent", "--harness", "--model", "--repo", "--branch"}

// normalizeFlagToken rewrites flags whose leading "--" was autocorrected into an em/en dash
// (e.g. "—-agent", "—agent", "–agent", "−agent") back to "--agent". Tokens that do not resolve to a
// known flag are returned unchanged so instruction text is never altered.
func normalizeFlagToken(tok string) string {
	if strings.HasPrefix(tok, "--") {
		return tok
	}
	rest := tok
	dashes := 0
	for _, r := range tok {
		if r == '-' {
			dashes++
		} else if r == '—' || r == '–' || r == '−' {
			dashes += 2
		} else {
			break
		}
		rest = rest[utf8.RuneLen(r):]
	}
	if dashes < 2 || dashes > 3 || rest == "" {
		return tok
	}
	candidate := "--" + rest
	name := candidate
	if idx := strings.IndexByte(candidate, '='); idx != -1 {
		name = candidate[:idx]
	}
	for _, f := range knownFlags {
		if strings.EqualFold(name, f) {
			return f + candidate[len(name):]
		}
	}
	return tok
}

var supportedCommands = map[string]bool{
	CmdImplement: true,
	CmdReview:    true,
	CmdFix:       true,
	CmdPlan:      true,
	CmdAsk:       true,
	CmdStop:      true,
}

// ParseSlashCommand inspects a comment body for a leading Scion slash command (/implement, /review, /fix, /plan, /ask, /stop).
// Comments not starting with '/' or starting with an unknown slash token return IsCommand=false.
func ParseSlashCommand(body string) ParsedCommand {
	trimmed := strings.TrimSpace(body)
	if !strings.HasPrefix(trimmed, "/") {
		return ParsedCommand{IsCommand: false}
	}

	// Split into first line and remaining lines so multi-line instructions stay intact.
	firstLine := trimmed
	restLines := ""
	if idx := strings.IndexByte(trimmed, '\n'); idx != -1 {
		firstLine = trimmed[:idx]
		restLines = strings.TrimSpace(trimmed[idx+1:])
	}

	fields := tokenizeCommandLine(firstLine)
	if len(fields) == 0 {
		return ParsedCommand{IsCommand: false}
	}

	cmdToken := strings.ToLower(strings.TrimPrefix(fields[0], "/"))
	if !supportedCommands[cmdToken] {
		return ParsedCommand{IsCommand: false}
	}

	out := ParsedCommand{
		IsCommand: true,
		Command:   cmdToken,
	}

	var instructionTokens []string
	args := fields[1:]
	for i := 0; i < len(args); i++ {
		tok := normalizeFlagToken(args[i])
		switch {
		case tok == "--new":
			out.NewAgent = true
		case tok == "--all":
			out.StopAll = true
		case strings.HasPrefix(tok, "--agent="):
			out.TargetAgent = unquoteFlagValue(strings.TrimPrefix(tok, "--agent="))
		case tok == "--agent" && i+1 < len(args):
			i++
			out.TargetAgent = unquoteFlagValue(args[i])
		case strings.HasPrefix(tok, "--harness="):
			out.Harness = strings.ToLower(unquoteFlagValue(strings.TrimPrefix(tok, "--harness=")))
		case tok == "--harness" && i+1 < len(args):
			i++
			out.Harness = strings.ToLower(unquoteFlagValue(args[i]))
		case strings.HasPrefix(tok, "--model="):
			out.Model = unquoteFlagValue(strings.TrimPrefix(tok, "--model="))
		case tok == "--model" && i+1 < len(args):
			i++
			out.Model = unquoteFlagValue(args[i])
		case strings.HasPrefix(tok, "--repo="):
			out.RepoURL = unquoteFlagValue(strings.TrimPrefix(tok, "--repo="))
		case tok == "--repo" && i+1 < len(args):
			i++
			out.RepoURL = unquoteFlagValue(args[i])
		case strings.HasPrefix(tok, "--branch="):
			out.BaseBranch = unquoteFlagValue(strings.TrimPrefix(tok, "--branch="))
		case tok == "--branch" && i+1 < len(args):
			i++
			out.BaseBranch = unquoteFlagValue(args[i])
		default:
			instructionTokens = append(instructionTokens, tok)
		}
	}

	if IsAutoAgent(out.TargetAgent) {
		out.TargetAgent = ""
		out.AutoAgent = true
	}

	inlineInstr := strings.Join(instructionTokens, " ")
	switch {
	case inlineInstr != "" && restLines != "":
		out.Instructions = inlineInstr + "\n" + restLines
	case inlineInstr != "":
		out.Instructions = inlineInstr
	default:
		out.Instructions = restLines
	}

	return out
}

// tokenizeCommandLine splits a command line on whitespace while keeping quoted segments
// (e.g. --model="Gemini 4 Argon (Medium)" or --model "Gemini 3.8 Flash (Medium)") intact.
// Quotes only open at the start of a token or immediately after '=' so apostrophes in prose
// (e.g. "user's") are never treated as quote delimiters.
func tokenizeCommandLine(line string) []string {
	var tokens []string
	var cur strings.Builder
	var quote byte

	for i := 0; i < len(line); i++ {
		ch := line[i]
		if quote != 0 {
			cur.WriteByte(ch)
			if ch == quote {
				quote = 0
			}
			continue
		}
		if ch == ' ' || ch == '\t' || ch == '\r' {
			if cur.Len() > 0 {
				tokens = append(tokens, cur.String())
				cur.Reset()
			}
			continue
		}
		if (ch == '"' || ch == '\'') && (cur.Len() == 0 || line[i-1] == '=') {
			// Only enter quote mode if a matching closing quote exists later on the line.
			if strings.IndexByte(line[i+1:], ch) != -1 {
				quote = ch
			}
		}
		cur.WriteByte(ch)
	}
	if cur.Len() > 0 {
		tokens = append(tokens, cur.String())
	}
	return tokens
}

func unquoteFlagValue(val string) string {
	val = strings.TrimSpace(val)
	if len(val) >= 2 {
		if (val[0] == '"' && val[len(val)-1] == '"') || (val[0] == '\'' && val[len(val)-1] == '\'') {
			return strings.TrimSpace(val[1 : len(val)-1])
		}
	}
	return val
}
