// Blocks builds older than app_config.min_supported_version (api.md 6.3).
// Checked once per launch; offline or on error the app is never blocked.
import { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { isVersionSupported } from '@lymbr/shared';
import { supabase } from '@/lib/supabase';

export const appVersion = Constants.expoConfig?.version ?? '0.0.0';

export function useUpdateRequired(): boolean {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase
      .from('app_config')
      .select('min_supported_version')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data && !isVersionSupported(appVersion, data.min_supported_version)) {
          setRequired(true);
        }
      })
      .then(undefined, () => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return required;
}
