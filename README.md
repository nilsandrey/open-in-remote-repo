# Open in Remote Repo

Open the current VS Code context on GitHub from the editor, Explorer, or command palette.

## Commands

This extension contributes two commands:

- **Open in Remote Repo: Current Branch** (`openInRemoteRepo.openCurrentBranch`)
- **Open in Remote Repo: Default Branch** (`openInRemoteRepo.openDefaultBranch`)

Both commands are available from the command palette. They are also contributed to editor and Explorer context menus.

## Usage

### Editor command palette

1. Open a file in a Git repository with a GitHub remote.
2. Optionally select one or more lines.
3. Run **Open in Remote Repo: Current Branch** or **Open in Remote Repo: Default Branch** from the command palette.

When text is selected, the generated GitHub URL points at the selected line range. With no selection, the URL points at the active cursor line in the open file.

### Explorer context menu

1. Right-click a file or folder in the VS Code Explorer.
2. Choose **Open in Remote Repo: Current Branch** or **Open in Remote Repo: Default Branch**.

Files open as GitHub `blob` URLs. Folders open as GitHub `tree` URLs.

### Workspace fallback

If no active file or Explorer resource is available, the command falls back to the first workspace folder and opens the repository root on GitHub.

## Branch behavior

- **Current Branch** opens the URL using the currently checked-out local Git branch.
- **Default Branch** opens the URL using the remote default branch. The extension first reads `refs/remotes/origin/HEAD`, then falls back to `main` or `master` when those branches exist.

## Supported remotes

The extension supports these GitHub remote URL formats:

- `git@github.com:owner/repo.git`
- `https://github.com/owner/repo.git`
- `ssh://git@github.com/owner/repo.git`

## Development

Install dependencies and compile the extension:

```sh
npm install
npm run compile
```

## Release workflow

When a pull request is merged into `main`, the release workflow builds the extension, packages a `.vsix` file, and creates a GitHub Release with the compiled extension attached.

The workflow uses the merged pull request description for release notes. Add a `## Release Notes` or `### Release Notes` section to the PR description; the text under that heading is copied into the GitHub Release notes.
