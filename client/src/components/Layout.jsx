import { useState } from 'react';
import { Header } from './Header';
import { Drawer } from './Drawer';

export function Layout({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="app-shell">
      <Header onOpenDrawer={() => setDrawerOpen(true)} />
      <Drawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <main className="app-main">{children}</main>
    </div>
  );
}
