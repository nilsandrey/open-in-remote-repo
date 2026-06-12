import * as cp from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';

type BranchMode = 'current' | 'default';
type TargetKind = 'file' | 'folder' | 'root';

interface TargetContext {
  uri: vscode.Uri;
  kind: TargetKind;
  startLine?: number;
  endLine?: number;
}

interface GitHubRemote {
  owner: string;
  repo: string;
}

class UserFacingError extends Error {}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('openInRemoteRepo.openCurrentBranch', async (...args: unknown[]) => {
      await openInRemoteRepo('current', args);
    }),
    vscode.commands.registerCommand('openInRemoteRepo.openDefaultBranch', async (...args: unknown[]) => {
      await openInRemoteRepo('default', args);
    }),
  );
}

export function deactivate(): void {
  // Nothing to dispose.
}

async function openInRemoteRepo(mode: BranchMode, commandArgs: unknown[]): Promise<void> {
  try {
    const target = await resolveTargetContext(commandArgs);
    const repoRoot = await resolveGitRoot(target);
    const remoteUrl = await readRemoteUrl(repoRoot);
    const remote = normalizeGitHubRemote(remoteUrl);

    if (!remote) {
      throw new UserFacingError(`The configured remote is not a supported GitHub remote: ${remoteUrl}`);
    }

    const branch = mode === 'current'
      ? await resolveCurrentBranch(repoRoot)
      : await resolveDefaultBranch(repoRoot);

    const url = buildGitHubUrl(remote, branch, repoRoot, target);
    await vscode.env.openExternal(vscode.Uri.parse(url));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(`Open in Remote Repo: ${message}`);
  }
}

async function resolveTargetContext(commandArgs: unknown[]): Promise<TargetContext> {
  const editor = vscode.window.activeTextEditor;

  if (editor?.document.uri.scheme === 'file') {
    const selection = editor.selection;

    if (!selection.isEmpty) {
      const startLine = Math.min(selection.start.line, selection.end.line) + 1;
      const endLine = Math.max(selection.start.line, selection.end.line) + 1;

      return {
        uri: editor.document.uri,
        kind: 'file',
        startLine,
        endLine,
      };
    }

    return {
      uri: editor.document.uri,
      kind: 'file',
      startLine: selection.active.line + 1,
    };
  }

  const explorerUri = extractExplorerUri(commandArgs);
  if (explorerUri) {
    return {
      uri: explorerUri,
      kind: await detectTargetKind(explorerUri),
    };
  }

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (workspaceFolder?.uri.scheme === 'file') {
    return {
      uri: workspaceFolder.uri,
      kind: 'root',
    };
  }

  throw new UserFacingError('No workspace folder or active file is available.');
}

function extractExplorerUri(commandArgs: unknown[]): vscode.Uri | undefined {
  for (const arg of commandArgs) {
    if (arg instanceof vscode.Uri && arg.scheme === 'file') {
      return arg;
    }

    if (Array.isArray(arg)) {
      const uri = arg.find((item: unknown): item is vscode.Uri => item instanceof vscode.Uri && item.scheme === 'file');
      if (uri) {
        return uri;
      }
    }
  }

  return undefined;
}

async function detectTargetKind(uri: vscode.Uri): Promise<TargetKind> {
  const stat = await fs.stat(uri.fsPath);
  return stat.isDirectory() ? 'folder' : 'file';
}

async function resolveGitRoot(target: TargetContext): Promise<string> {
  const cwd = target.kind === 'file' ? path.dirname(target.uri.fsPath) : target.uri.fsPath;
  const repoRoot = await runGit(['rev-parse', '--show-toplevel'], cwd, 'The target is not inside a Git repository.');
  return repoRoot.trim();
}

async function readRemoteUrl(repoRoot: string): Promise<string> {
  const originUrl = await runGitOptional(['remote', 'get-url', 'origin'], repoRoot);
  if (originUrl) {
    return originUrl.trim();
  }

  const remoteNames = await runGitOptional(['remote'], repoRoot);
  for (const remoteName of remoteNames.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)) {
    const remoteUrl = await runGitOptional(['remote', 'get-url', remoteName], repoRoot);
    if (remoteUrl) {
      return remoteUrl.trim();
    }
  }

  throw new UserFacingError('No Git remote is configured for this repository.');
}

function normalizeGitHubRemote(remoteUrl: string): GitHubRemote | undefined {
  const patterns = [
    /^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/,
    /^https:\/\/github\.com\/([^/]+)\/(.+?)(?:\.git)?(?:\/)?$/,
    /^ssh:\/\/git@github\.com\/([^/]+)\/(.+?)(?:\.git)?$/,
  ];

  for (const pattern of patterns) {
    const match = remoteUrl.trim().match(pattern);
    if (match) {
      return {
        owner: match[1],
        repo: match[2],
      };
    }
  }

  return undefined;
}

async function resolveCurrentBranch(repoRoot: string): Promise<string> {
  const branch = await runGit(['branch', '--show-current'], repoRoot, 'Unable to detect the current Git branch.');
  const trimmed = branch.trim();

  if (!trimmed) {
    throw new UserFacingError('Unable to detect the current Git branch.');
  }

  return trimmed;
}

async function resolveDefaultBranch(repoRoot: string): Promise<string> {
  const symbolicRef = await runGitOptional(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], repoRoot);
  const defaultBranch = symbolicRef.trim().replace(/^origin\//, '');

  if (defaultBranch) {
    return defaultBranch;
  }

  for (const fallback of ['main', 'master']) {
    const remoteRef = await runGitOptional(['show-ref', '--verify', `refs/remotes/origin/${fallback}`], repoRoot);
    const localRef = await runGitOptional(['show-ref', '--verify', `refs/heads/${fallback}`], repoRoot);

    if (remoteRef || localRef) {
      return fallback;
    }
  }

  throw new UserFacingError('Unable to detect the remote default branch, and neither main nor master exists as a fallback.');
}

function buildGitHubUrl(remote: GitHubRemote, branch: string, repoRoot: string, target: TargetContext): string {
  const baseUrl = `https://github.com/${encodePathSegment(remote.owner)}/${encodePathSegment(remote.repo)}`;
  const encodedBranch = encodePathPreservingSlashes(branch);

  if (target.kind === 'root' || path.resolve(target.uri.fsPath) === path.resolve(repoRoot)) {
    return `${baseUrl}/tree/${encodedBranch}`;
  }

  const relativePath = path.relative(repoRoot, target.uri.fsPath);
  const encodedPath = encodePathPreservingSlashes(relativePath);

  if (target.kind === 'folder') {
    return `${baseUrl}/tree/${encodedBranch}/${encodedPath}`;
  }

  const fragment = buildLineFragment(target);
  return `${baseUrl}/blob/${encodedBranch}/${encodedPath}${fragment}`;
}

function buildLineFragment(target: TargetContext): string {
  if (!target.startLine) {
    return '';
  }

  if (target.endLine && target.endLine !== target.startLine) {
    return `#L${target.startLine}-L${target.endLine}`;
  }

  return `#L${target.startLine}`;
}

function encodePathPreservingSlashes(value: string): string {
  return value.split(/[\\/]+/).map(encodePathSegment).join('/');
}

function encodePathSegment(value: string): string {
  return encodeURIComponent(value).replace(/%2F/gi, '/');
}

async function runGit(args: string[], cwd: string, userMessage: string): Promise<string> {
  try {
    return await execFile('git', args, cwd);
  } catch {
    throw new UserFacingError(userMessage);
  }
}

async function runGitOptional(args: string[], cwd: string): Promise<string> {
  try {
    return await execFile('git', args, cwd);
  } catch {
    return '';
  }
}

function execFile(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    cp.execFile(command, args, { cwd }, (error: Error | null, stdout: { toString(): string }, stderr: { toString(): string }) => {
      if (error) {
        reject(new Error(stderr.toString() || error.message));
        return;
      }

      resolve(stdout.toString());
    });
  });
}
