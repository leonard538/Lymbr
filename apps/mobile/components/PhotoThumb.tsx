import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { photoUri, remotePhotoUri } from '@/features/photos/photos';
import { useTheme } from '@/theme/theme';

/** A photo by id and storage path: the local file, or a signed URL when online. */
export function PhotoThumb({
  photoId,
  storagePath,
  size,
  style,
}: {
  photoId: string;
  storagePath: string;
  size: number | { width: number; height: number };
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    photoUri(photoId, storagePath)
      .then((u) => alive && setUri(u))
      .catch(() => alive && setUri(null));
    return () => {
      alive = false;
    };
  }, [photoId, storagePath]);
  const dims = typeof size === 'number' ? { width: size, height: size } : size;
  if (!uri)
    return <View style={[dims, { backgroundColor: colors.rule, borderRadius: 4 }, style]} />;
  return (
    <Image
      source={{ uri }}
      style={[dims, { borderRadius: 4 }, style as object]}
      contentFit="cover"
      accessibilityIgnoresInvertColors
    />
  );
}

/** A friend's photo by storage path (signed URL; needs a connection). */
export function RemotePhoto({
  storagePath,
  width,
  height,
  style,
}: {
  storagePath: string;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    remotePhotoUri(storagePath)
      .then((u) => alive && setUri(u))
      .catch(() => alive && setUri(null));
    return () => {
      alive = false;
    };
  }, [storagePath]);
  const dims = { width, height, borderRadius: 8 };
  if (!uri) return <View style={[dims, { backgroundColor: colors.rule }, style]} />;
  return (
    <Image
      source={{ uri }}
      style={[dims, style as object]}
      contentFit="cover"
      accessibilityIgnoresInvertColors
      accessibilityLabel="Session photo"
    />
  );
}
