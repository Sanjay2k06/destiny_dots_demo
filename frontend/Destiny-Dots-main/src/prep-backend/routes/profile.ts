import { Hono, type Context } from 'hono';
import { prisma } from '../db/prisma.js';
import { requireAuth, serializeUser } from '../middleware/auth.js';
import { deleteStoredFile, storeFile } from '../services/storage.js';

export const profileRoutes = new Hono();

function serializeProfile(
  profile: {
    id: number;
    userId: number;
    profilePictureUrl: string;
    bio: string;
    skills: string;
    education: string;
    designation: string;
    location: string;
    updatedAt: Date;
  },
  user: Parameters<typeof serializeUser>[0]
) {
  return {
    id: profile.id,
    user: serializeUser(user),
    profile_picture: profile.profilePictureUrl || null,
    bio: profile.bio,
    skills: profile.skills,
    education: profile.education,
    designation: profile.designation,
    location: profile.location,
    updated_at: profile.updatedAt.toISOString(),
  };
}

async function getOrCreateProfile(userId: number) {
  let profile = await prisma.profile.findUnique({ where: { userId } });
  if (!profile) {
    profile = await prisma.profile.create({ data: { userId } });
  }
  return profile;
}

profileRoutes.get('/me/', requireAuth, async (c) => {
  const user = c.get('user');
  const profile = await getOrCreateProfile(user.id);
  return c.json(serializeProfile(profile, user));
});

const updateProfileHandler = async (c: Context) => {
  const user = c.get('user');
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));

  const userUpdates: Record<string, string> = {};
  if (typeof body.first_name === 'string') userUpdates.firstName = body.first_name;
  if (typeof body.last_name === 'string') userUpdates.lastName = body.last_name;
  if (typeof body.phone === 'string') userUpdates.phone = body.phone;

  const updatedUser =
    Object.keys(userUpdates).length > 0
      ? await prisma.user.update({ where: { id: user.id }, data: userUpdates })
      : user;

  const profileData: Record<string, string> = {};
  if (typeof body.bio === 'string') profileData.bio = body.bio;
  if (typeof body.skills === 'string') profileData.skills = body.skills;
  if (typeof body.education === 'string') profileData.education = body.education;
  if (typeof body.designation === 'string') profileData.designation = body.designation;
  if (typeof body.location === 'string') profileData.location = body.location;

  await getOrCreateProfile(user.id);
  const profile = await prisma.profile.update({
    where: { userId: user.id },
    data: profileData,
  });

  return c.json(serializeProfile(profile, updatedUser));
};

profileRoutes.put('/me/', requireAuth, updateProfileHandler);
profileRoutes.patch('/me/', requireAuth, updateProfileHandler);

profileRoutes.post('/upload-picture/', requireAuth, async (c) => {
  const user = c.get('user');
  const formData = await c.req.parseBody();
  const file = formData['profile_picture'];
  if (!(file instanceof File)) {
    return c.json({ detail: 'profile_picture file is required.' }, 400);
  }
  const ab = await file.arrayBuffer();
  const buffer = Buffer.from(ab);
  if (buffer.length > 3 * 1024 * 1024) {
    return c.json({ detail: 'Image size must be under 3 MB.' }, 400);
  }

  const existing = await getOrCreateProfile(user.id);
  if (existing.profilePictureUrl) {
    await deleteStoredFile(existing.profilePictureUrl);
  }

  const stored = await storeFile(
    `profile_pics/user_${user.id}_${Date.now()}_${file.name}`,
    buffer,
    file.type || 'image/png'
  );

  const pictureUrl = stored.url || `/api/profile/picture/${user.id}/?t=${Date.now()}`;
  const updated = await prisma.profile.update({
    where: { userId: user.id },
    data: {
      profilePictureUrl: pictureUrl,
      profilePictureData: stored.data ? new Uint8Array(stored.data) : null,
      profilePictureMime: file.type || 'image/png',
    },
  });

  return c.json(serializeProfile(updated, user));
});

profileRoutes.get('/picture/:userId/', async (c) => {
  const userId = Number(c.req.param('userId'));
  const profile = await prisma.profile.findUnique({ where: { userId } });
  if (!profile || !profile.profilePictureData) {
    return c.notFound();
  }
  return new Response(new Uint8Array(profile.profilePictureData), {
    headers: {
      'Content-Type': profile.profilePictureMime || 'image/png',
      'Cache-Control': 'public, max-age=3600',
    },
  });
});
