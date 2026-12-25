import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, ExternalLink, Newspaper, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { adminDeletePost, adminListPosts, adminSavePost } from "@/lib/blog.functions";
import { readingMinutes, slugifyTitle, type BlogPost } from "@/lib/blog";
import { BlogMarkdown } from "@/components/blog/BlogMarkdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type FormState = {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  bodyMd: string;
  coverImageUrl: string;
  authorName: string;
  isPublished: boolean;
  /** "YYYY-MM-DDTHH:mm" in the browser's time zone (the value of a datetime-local input). */
  publishedAt: string;
};

const emptyForm: FormState = { title: "", slug: "", excerpt: "", bodyMd: "", coverImageUrl: "", authorName: "Kutchi Hub Team", isPublished: false, publishedAt: "" };

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fromPost = (p: BlogPost): FormState => ({
  id: p.id,
  title: p.title,
  slug: p.slug,
  excerpt: p.excerpt ?? "",
  bodyMd: p.body_md,
  coverImageUrl: p.cover_image_url ?? "",
  authorName: p.author_name ?? "",
  isPublished: p.is_published,
  publishedAt: toLocalInput(p.published_at),
});

export function BlogManager() {
  const qc = useQueryClient();
  const { data, refetch, isLoading } = useQuery({ queryKey: ["admin", "blog-posts"], queryFn: () => adminListPosts() });
  const saveFn = useServerFn(adminSavePost);
  const deleteFn = useServerFn(adminDeletePost);
  const [form, setForm] = useState<FormState | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const posts = data?.posts ?? [];
  const tableReady = data?.tableReady ?? true;
  const minutes = useMemo(() => (form ? readingMinutes(form.bodyMd) : 0), [form]);

  const open = (f: FormState) => {
    setForm(f);
    setSlugTouched(!!f.id);
    setPreview(false);
  };
  const set = (patch: Partial<FormState>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await saveFn({
        data: {
          id: form.id,
          title: form.title,
          slug: form.slug,
          excerpt: form.excerpt || null,
          bodyMd: form.bodyMd,
          coverImageUrl: form.coverImageUrl || null,
          authorName: form.authorName || null,
          isPublished: form.isPublished,
          publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null,
        },
      });
      toast.success(form.isPublished ? "Article saved and published" : "Draft saved");
      setForm(null);
      await refetch();
      qc.invalidateQueries({ queryKey: ["blog"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: BlogPost) => {
    if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
    try {
      await deleteFn({ data: { id: p.id } });
      toast.success("Article deleted");
      await refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete");
    }
  };

  if (!tableReady) {
    return (
      <Card>
        <CardContent className="space-y-2 p-5 text-sm">
          <p className="font-semibold">The blog table has not been created yet.</p>
          <p className="text-muted-foreground">
            Run <code className="rounded bg-muted px-1">supabase/pending/blog/01_blog_posts.sql</code> in the Supabase SQL editor, then reload this page.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (form) {
    return (
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{form.id ? "Edit article" : "New article"}</h3>
            <Button variant="ghost" size="sm" onClick={() => setForm(null)}>
              <X className="mr-1 h-4 w-4" /> Close
            </Button>
          </div>

          <div>
            <Label htmlFor="bp-title">Title *</Label>
            <Input
              id="bp-title"
              value={form.title}
              maxLength={160}
              onChange={(e) => set({ title: e.target.value, ...(slugTouched ? {} : { slug: slugifyTitle(e.target.value) }) })}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="bp-slug">Address (slug) *</Label>
            <Input
              id="bp-slug"
              value={form.slug}
              maxLength={100}
              onChange={(e) => {
                setSlugTouched(true);
                set({ slug: e.target.value.toLowerCase() });
              }}
              className="mt-1 font-mono text-sm"
            />
            <p className="mt-1 text-xs text-muted-foreground">kutchihub.com/blog/{form.slug || "your-slug"}. Changing it later breaks links already shared.</p>
          </div>
          <div>
            <Label htmlFor="bp-excerpt">Short summary (shown in the list and on Google, 300 letters at most)</Label>
            <Textarea id="bp-excerpt" rows={2} value={form.excerpt} maxLength={300} onChange={(e) => set({ excerpt: e.target.value })} className="mt-1" />
            <p className="mt-1 text-xs text-muted-foreground">Leave empty to use the start of the article.</p>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="bp-body">Article (Markdown) *</Label>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPreview((v) => !v)}>
                <Eye className="mr-1 h-4 w-4" /> {preview ? "Edit" : "Preview"}
              </Button>
            </div>
            {preview ? (
              <div className="mt-1 min-h-[200px] rounded-md border border-border p-4">
                <BlogMarkdown markdown={form.bodyMd} />
              </div>
            ) : (
              <Textarea id="bp-body" rows={18} value={form.bodyMd} onChange={(e) => set({ bodyMd: e.target.value })} className="mt-1 font-mono text-sm" />
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Use ## for headings, **bold**, *italic*, - for bullets, 1. for numbers, [text](https://...) for links, ![description](https://image-url) for pictures. About {minutes} min read.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="bp-cover">Cover image (https address)</Label>
              <Input id="bp-cover" value={form.coverImageUrl} onChange={(e) => set({ coverImageUrl: e.target.value })} placeholder="https://..." className="mt-1" />
            </div>
            <div>
              <Label htmlFor="bp-author">Author name</Label>
              <Input id="bp-author" value={form.authorName} maxLength={80} onChange={(e) => set({ authorName: e.target.value })} className="mt-1" />
            </div>
          </div>
          {form.coverImageUrl && /^https?:\/\//i.test(form.coverImageUrl) && <img src={form.coverImageUrl} alt="" className="max-h-40 rounded-lg border border-border" />}
          <div className="grid items-end gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="bp-date">Publish date</Label>
              <Input id="bp-date" type="datetime-local" value={form.publishedAt} onChange={(e) => set({ publishedAt: e.target.value })} className="mt-1" />
              <p className="mt-1 text-xs text-muted-foreground">Empty = now. A future date keeps it hidden until then.</p>
            </div>
            <div className="flex items-center gap-3 pb-6">
              <Switch id="bp-pub" checked={form.isPublished} onCheckedChange={(v) => set({ isPublished: v })} />
              <Label htmlFor="bp-pub">{form.isPublished ? "Published" : "Draft (not visible)"}</Label>
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>
              <Save className="mr-2 h-4 w-4" /> {saving ? "Saving..." : "Save"}
            </Button>
            <Button variant="outline" onClick={() => setForm(null)} disabled={saving}>
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <Newspaper className="h-5 w-5" /> Blog articles ({posts.length})
        </h3>
        <Button onClick={() => open(emptyForm)}>
          <Plus className="mr-2 h-4 w-4" /> New article
        </Button>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : posts.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">No articles yet. Click &ldquo;New article&rdquo; to write the first one.</CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {posts.map((p) => {
            const live = p.is_published && (!p.published_at || new Date(p.published_at) <= new Date());
            return (
              <li key={p.id}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        /blog/{p.slug} · {p.published_at ? new Date(p.published_at).toLocaleDateString("en-IN") : "no date"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={live ? "default" : "secondary"}>{live ? "Live" : p.is_published ? "Scheduled" : "Draft"}</Badge>
                      {live && (
                        <Button asChild variant="ghost" size="icon" aria-label="View on the website">
                          <a href={`/blog/${p.slug}`} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => open(fromPost(p))}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => remove(p)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
