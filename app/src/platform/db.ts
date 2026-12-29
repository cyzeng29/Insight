export type SqlValue = string | number | null;

export interface Statement {
  sql: string;
  params?: SqlValue[];
}

/** The app's one way to its database. Each device or test brings its own version. */
export interface Db {
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs every statement, or none of them if one fails. */
  batch(statements: Statement[]): Promise<void>;
}
