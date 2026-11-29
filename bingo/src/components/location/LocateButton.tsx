'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';
import type { Place } from '@/lib/location';
import { getBrowserSupabase } from '@/lib/supabase/client';

/**
 * « Autour de moi » : la position n'est demandée qu'au clic, puis convertie en commune.
 * Seule la commune est conservée, jamais les coordonnées précises.
 */
export function LocateButton({
  onLocated,
  onError,
  className = 'btn btn-secondary btn-sm',
  label = 'Autour de moi',
}: {
  onLocated: (place: Place) => void;
  onError: (message: string) => void;
  className?: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  function locate() {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      onError('La localisation n’est pas disponible sur cet appareil. Saisissez votre commune.');
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { data, error } = await getBrowserSupabase().rpc('nearest_commune', {
            p_lat: pos.coords.latitude,
            p_lon: pos.coords.longitude,
          });
          const row = Array.isArray(data) ? data[0] : null;
          if (error || !row) {
            onError('Nous n’avons pas trouvé de commune française à proximité. Saisissez votre commune.');
          } else {
            onLocated({ insee: row.insee, name: row.name, department: row.department, lat: row.lat, lon: row.lon, postalCode: row.postal_code });
          }
        } catch {
          onError('La connexion a été interrompue. Réessayez ou saisissez votre commune.');
        } finally {
          setBusy(false);
        }
      },
      (err) => {
        setBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          onError('Localisation refusée. Pas de souci : saisissez votre commune.');
        } else {
          onError('Position introuvable pour le moment. Saisissez votre commune.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  }

  return (
    <button type="button" className={className} onClick={locate} disabled={busy} aria-busy={busy}>
      <Icon name="locate" className="size-5" />
      {busy ? 'Localisation…' : label}
    </button>
  );
}
