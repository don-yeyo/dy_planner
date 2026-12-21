import { useState } from 'react';
import { useAuth } from '../config/AuthContext';
import { Header } from './Header';
import { Drawer } from './Drawer';

export function Layout({ children }) {
  const { canViewManagement } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="app-shell">
      <Header
        onOpenDrawer={() => setDrawerOpen(true)}
        showDrawerButton={canViewManagement}
      />
      {canViewManagement && (
        <Drawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
      )}
      <main className="app-main">{children}</main>
    </div>
  );
}
