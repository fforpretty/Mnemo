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
