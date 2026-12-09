export type AppPage = "home" | "writing" | "knowledge" | "settings";

export type NavItem = {
  id: AppPage;
  label: string;
  description: string;
};
