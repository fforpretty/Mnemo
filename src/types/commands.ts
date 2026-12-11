export type PingResponse = {
  ok: boolean;
  message: string;
};

export type DbHealthResponse = {
  ok: boolean;
  db_path: string;
  written_value: string;
  read_value: string;
};

/** Successful restore outcome from `restore_database` (no internal paths). */
export type RestoreReport = {
  applied_prefix_len: number;
  known_migration_count: number;
};
