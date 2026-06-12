declare module 'node:child_process' {
  export interface ExecFileOptions {
    cwd?: string;
  }

  export interface ExecFileError extends Error {
    code?: string | number;
  }

  export function execFile(
    command: string,
    args: readonly string[],
    options: ExecFileOptions,
    callback: (error: ExecFileError | null, stdout: { toString(): string }, stderr: { toString(): string }) => void,
  ): void;
}

declare module 'node:fs/promises' {
  export interface Stats {
    isDirectory(): boolean;
  }

  export function stat(path: string): Promise<Stats>;
}

declare module 'node:path' {
  export function dirname(path: string): string;
  export function relative(from: string, to: string): string;
  export function resolve(...paths: string[]): string;
}

declare module 'vscode' {
  export class Uri {
    readonly scheme: string;
    readonly fsPath: string;

    static parse(value: string): Uri;
  }

  export interface Disposable {
    dispose(): void;
  }

  export interface ExtensionContext {
    subscriptions: Disposable[];
  }

  export interface Position {
    readonly line: number;
  }

  export interface Selection {
    readonly start: Position;
    readonly end: Position;
    readonly active: Position;
    readonly isEmpty: boolean;
  }

  export interface TextDocument {
    readonly uri: Uri;
  }

  export interface TextEditor {
    readonly document: TextDocument;
    readonly selection: Selection;
  }

  export interface WorkspaceFolder {
    readonly uri: Uri;
  }

  export namespace commands {
    export function registerCommand(command: string, callback: (...args: unknown[]) => unknown): Disposable;
  }

  export namespace env {
    export function openExternal(target: Uri): Thenable<boolean>;
  }

  export namespace window {
    export const activeTextEditor: TextEditor | undefined;
    export function showErrorMessage(message: string): Thenable<string | undefined>;
  }

  export namespace workspace {
    export const workspaceFolders: readonly WorkspaceFolder[] | undefined;
  }
}
