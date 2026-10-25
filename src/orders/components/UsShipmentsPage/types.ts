import { type Board } from "./api";

/** Runs a board action, shows its result; resolves true when it succeeded. */
export type Run = (action: () => Promise<Board>, done?: string) => Promise<boolean>;
