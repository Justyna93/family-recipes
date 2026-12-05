import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { auth } from "@/auth";
import { updateRecipe, deleteRecipe, RECIPES_TAG, recipeTag } from "@/lib/db";
import { ALLOWED_CATEGORIES } from "@/lib/categories";
import { createClient } from "@supabase/supabase-js";

function revalidateRecipe(slug: string) {
  revalidateTag(recipeTag(slug));
  revalidateTag(RECIPES_TAG);
  revalidatePath(`/recipes/${slug}`);
  revalidatePath("/");
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const patch: { title?: string; notes?: string; categories?: string[] } = {};

  if (typeof body.title === "string") patch.title = body.title.trim();
  if (typeof body.notes === "string") patch.notes = body.notes.trim();
  if (Array.isArray(body.categories)) {
    const allowed = new Set<string>(ALLOWED_CATEGORIES);
    const filtered: string[] = [];
    const seen = new Set<string>();
    for (const c of body.categories) {
      if (typeof c === "string" && allowed.has(c) && !seen.has(c)) {
        seen.add(c);
        filtered.push(c);
      }
    }
    patch.categories = filtered;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "No valid fields" }, { status: 400 });
  }

  try {
    await updateRecipe(params.slug, patch);
    revalidateRecipe(params.slug);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await deleteRecipe(params.slug);
    revalidateRecipe(params.slug);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function extFromContentType(contentType: string): string | null {
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("avif")) return "avif";
  if (contentType.includes("heic") || contentType.includes("heif")) return "heic";
  return null;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No file" }, { status: 400 });
  }

  const ext = extFromContentType(file.type || "");
  if (!ext) {
    return NextResponse.json(
      { error: "Please choose a JPEG, PNG, WebP, GIF, AVIF or HEIC image" },
      { status: 400 }
    );
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "That image is too large (max 10 MB)" },
      { status: 400 }
    );
  }

  try {
    const supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const path = `recipes/${params.slug}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const upload = await supabase.storage
      .from("recipe-images")
      .upload(path, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (upload.error) {
      return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }

    const { data } = supabase.storage
      .from("recipe-images")
      .getPublicUrl(path);

    // The storage path is stable per slug + extension, so a replacement
    // image reuses the same public URL. Add a version query so browsers
    // and the CDN don't keep serving the previous photo.
    const imageUrl = `${data.publicUrl}?v=${Date.now()}`;

    await updateRecipe(params.slug, { image_url: imageUrl });
    revalidateRecipe(params.slug);

    return NextResponse.json({ image_url: imageUrl });
  } catch {
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
