import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && anonKey ? createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export const isLiveMode = Boolean(supabase);

export function toAppReport(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type === 'lost' ? 'Lost' : 'Found',
    item: row.title,
    location: row.location,
    description: row.description || '',
    image_path: row.image_url || '',
    created_at: row.created_at,
    status: row.status === 'open' ? 'pending' : row.status,
  };
}

export function toDatabaseReport(report, userId) {
  return {
    user_id: userId,
    type: report.type.toLowerCase(),
    title: report.item,
    description: report.description,
    category: report.category || 'other',
    location: report.location,
    image_url: report.image_path || null,
    status: 'open',
  };
}

export async function uploadItemImage(file, userId) {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Images must be smaller than 5 MB.');

  const extension = file.type.split('/')[1].replace('jpeg', 'jpg');
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('item-images').upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from('item-images').getPublicUrl(path).data.publicUrl;
}
