// Session photos (FR-036, FR-122, api.md 5.1): pick → compress → keep a
// local copy → record the row through sync → upload the file when online.
import { useEffect } from 'react';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useStatus } from '@powersync/react-native';
import { addPhotoRecord } from '@/db/actions';
import { db, newId } from '@/db/database';
import { supabase } from '@/lib/supabase';

const BUCKET = 'session-photos';
const LONGEST_SIDE = 1600;
const MAX_ATTEMPTS = 8;

function photoDir(): Directory {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export function localPhotoFile(photoId: string): File {
  return new File(photoDir(), `${photoId}.jpg`);
}

/**
 * Lets the user take or choose a photo, compresses it (longest side 1600 px,
 * JPEG 0.8; re-encoding drops EXIF location) and adds it to the session.
 * Returns false when the user cancels.
 */
export async function addSessionPhoto(
  userId: string,
  sessionId: string,
  source: 'camera' | 'library',
): Promise<boolean> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted)
    throw new Error('Lymbr needs permission to use your photos. You can allow it in Settings.');

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return false;

  const landscape = asset.width >= asset.height;
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > LONGEST_SIDE) {
    context.resize(landscape ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });

  const photoId = newId();
  const target = localPhotoFile(photoId);
  await new File(saved.uri).copy(target);
  await addPhotoRecord(userId, sessionId, photoId, target.uri, {
    width: saved.width,
    height: saved.height,
  });
  return true;
}

interface PendingUpload {
  id: string;
  photo_id: string;
  storage_path: string;
  local_uri: string;
  attempts: number;
}

let running = false;

/** Uploads queued photo files. Failures retry later; nothing is dropped. */
export async function uploadPendingPhotos(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const pending = await db.getAll<PendingUpload>(
      `SELECT id, photo_id, storage_path, local_uri, attempts FROM photo_uploads
       WHERE status = 'pending' ORDER BY created_at`,
    );
    for (const item of pending) {
      try {
        const file = new File(item.local_uri);
        if (!file.exists) throw new Error('The photo file is missing on this phone.');
        const bytes = await file.arrayBuffer();
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(item.storage_path, bytes, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        await db.execute(
          "UPDATE photo_uploads SET status = 'uploaded', last_error = NULL WHERE id = ?",
          [item.id],
        );
      } catch (e) {
        const attempts = item.attempts + 1;
        await db.execute(
          'UPDATE photo_uploads SET attempts = ?, status = ?, last_error = ? WHERE id = ?',
          [
            attempts,
            attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
            e instanceof Error ? e.message : String(e),
            item.id,
          ],
        );
      }
    }
  } finally {
    running = false;
  }
}

/** Runs the upload queue whenever sync is connected, and every minute. */
export function usePhotoUploader(enabled: boolean) {
  const status = useStatus();
  const connected = status.connected;
  useEffect(() => {
    if (!enabled || !connected) return;
    uploadPendingPhotos();
    const timer = setInterval(uploadPendingPhotos, 60_000);
    return () => clearInterval(timer);
  }, [enabled, connected]);
}

/** Uri to show: the local file if this phone has it, else a short-lived signed URL. */
export async function photoUri(photoId: string, storagePath: string): Promise<string | null> {
  const local = localPhotoFile(photoId);
  if (local.exists) return local.uri;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 3600);
  return data?.signedUrl ?? null;
}

export async function retryFailedPhotos() {
  await db.execute(
    "UPDATE photo_uploads SET status = 'pending', attempts = 0 WHERE status = 'failed'",
  );
  await uploadPendingPhotos();
}

/** A friend's photo: there is no local file, only a short-lived signed URL. */
export async function remotePhotoUri(storagePath: string): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 3600);
  return data?.signedUrl ?? null;
}
