import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { PublicBookingView } from './components/PublicBookingView.tsx';
import { OwnerLoginView } from './components/OwnerLoginView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { OfflineIndicator } from './components/PWAControls.tsx';
import type { AppointmentChannel } from './shared/types.ts';

const DEFAULT_SALON_ID = 'estudio-malva';

function readInitialParams() {
  const params = new URLSearchParams(window.location.search);
  const salonId = params.get('salon_id')?.trim() || DEFAULT_SALON_ID;
  const view: 'public' | 'admin' = params.get('view') === 'admin' ? 'admin' : 'public';
  const rawChannel = params.get('channel')?.toLowerCase();
  const channel: AppointmentChannel = rawChannel === 'messenger' ? 'messenger' : 'web';
  return { salonId, view, channel };
}

export default function App() {
  const initial = readInitialParams();
  const [salonId, setSalonId] = useState(initial.salonId);
  const [salonDisplayName, setSalonDisplayName] = useState('Estudio Malva');
  const [view, setView] = useState<'public' | 'admin'>(initial.view);
  const [channel] = useState<AppointmentChannel>(initial.channel);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const navigateTo = (nextView: 'public' | 'admin', targetSalonId = salonId) => {
    setView(nextView);
    setSalonId(targetSalonId);
    const params = new URLSearchParams(window.location.search);
    params.set('salon_id', targetSalonId);
    if (nextView === 'admin') {
      params.set('view', 'admin');
    } else {
      params.delete('view');
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', nextUrl);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <>
      {view === 'public' ? (
        <PublicBookingView
          salonId={salonId}
          initialChannel={channel}
          onOpenOwnerLogin={() => navigateTo('admin')}
          onSalonLoaded={(name) => setSalonDisplayName(name)}
        />
      ) : !authReady ? (
        <div className="flex min-h-screen items-center justify-center bg-[#f8f5f4]">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#e8e0dd] border-t-[#9b4d6a]" />
        </div>
      ) : authUser ? (
        <AdminDashboard
          onOpenPublicView={(id) => navigateTo('public', id)}
          onSignedOut={() => navigateTo('public')}
        />
      ) : (
        <OwnerLoginView
          salonName={salonDisplayName}
          onBack={() => navigateTo('public')}
          onAuthenticated={() => {
            /* onAuthStateChanged switches view automatically */
          }}
        />
      )}
      <OfflineIndicator />
    </>
  );
}
