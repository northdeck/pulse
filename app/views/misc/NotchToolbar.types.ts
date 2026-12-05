export type NotchAction = "history" | "updates" | "rss";

export interface NotchToolbarItem {
  name: string;
  kind: "Action" | "Feed";
  action: NotchAction;
}

export interface NotchToolbarProps {
  onGetUpdates: () => void;
  updatesOpen: boolean;
}
