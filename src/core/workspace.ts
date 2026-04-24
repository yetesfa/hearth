import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { simpleGit, type SimpleGit } from "simple-git";
import { hearthWorkspaceDir } from "./paths.js";

export class Workspace {
  readonly path: string;
  readonly git: SimpleGit;

  constructor(path: string = hearthWorkspaceDir()) {
    this.path = path;
    this.git = simpleGit(path);
  }

  exists(): boolean {
    return existsSync(this.path);
  }

  async init(branch: string): Promise<void> {
    if (this.exists()) {
      throw new Error(`workspace already exists at ${this.path}`);
    }
    await mkdir(this.path, { recursive: true });
    await this.git.init();
    await this.git.checkoutLocalBranch(branch);
  }

  async clone(remote: string, branch: string): Promise<void> {
    if (this.exists()) {
      throw new Error(`workspace already exists at ${this.path}`);
    }
    await mkdir(this.path, { recursive: true });
    await simpleGit().clone(remote, this.path, ["--branch", branch]);
  }

  async cloneOrInit(remote: string, branch: string): Promise<"cloned" | "initialized"> {
    try {
      await this.clone(remote, branch);
      return "cloned";
    } catch {
      // empty remote or branch doesn't exist — init locally and set remote
      await this.init(branch);
      await this.git.addRemote("origin", remote);
      return "initialized";
    }
  }

  async fetch(): Promise<void> {
    await this.git.fetch();
  }

  async currentBranch(): Promise<string> {
    const status = await this.git.status();
    return status.current ?? "main";
  }

  async ahead(): Promise<number> {
    const status = await this.git.status();
    return status.ahead;
  }

  async behind(): Promise<number> {
    const status = await this.git.status();
    return status.behind;
  }

  async hasRemote(): Promise<boolean> {
    const remotes = await this.git.getRemotes();
    return remotes.some((r) => r.name === "origin");
  }

  async hasCommits(): Promise<boolean> {
    try {
      await this.git.revparse(["HEAD"]);
      return true;
    } catch {
      return false;
    }
  }

  async stageAll(): Promise<void> {
    await this.git.add(["-A"]);
  }

  async commit(message: string): Promise<void> {
    await this.git.commit(message, undefined, { "--allow-empty": null });
  }

  async push(branch: string): Promise<void> {
    await this.git.push(["-u", "origin", branch]);
  }

  async pullFastForward(branch: string): Promise<void> {
    await this.git.pull("origin", branch, ["--ff-only"]);
  }

  async hasUncommittedChanges(): Promise<boolean> {
    const status = await this.git.status();
    return !status.isClean();
  }
}
