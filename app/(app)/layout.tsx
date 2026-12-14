import { AppShell } from "@/components/AppShell";
import { DataProvider } from "@/components/DataProvider";
import { ListsProvider } from "@/components/lists/ListsProvider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <DataProvider>
      <ListsProvider>
        <AppShell>{children}</AppShell>
      </ListsProvider>
    </DataProvider>
  );
}
