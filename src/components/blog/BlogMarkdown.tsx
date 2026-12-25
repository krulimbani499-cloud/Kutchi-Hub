import type { ReactNode } from "react";
import { parseInline, parseMarkdown, safeUrl, type MdBlock } from "@/lib/blog";

// Draws an article body. The Markdown is turned into React elements (see lib/blog.ts): no raw HTML is ever inserted, links are checked,
// and external links open safely.

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((p, i): ReactNode => {
        if (p.type === "strong") return <strong key={i} className="font-semibold text-foreground">{p.text}</strong>;
        if (p.type === "em") return <em key={i}>{p.text}</em>;
        if (p.type === "code") return <code key={i} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{p.text}</code>;
        if (p.type === "link") {
          const external = /^https?:\/\//i.test(p.href) && !/^https?:\/\/(www\.)?kutchihub\.com/i.test(p.href);
          return (
            <a key={i} href={p.href} className="text-primary underline" {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {p.text}
            </a>
          );
        }
        return <span key={i}>{p.text}</span>;
      })}
    </>
  );
}

function Block({ block }: { block: MdBlock }) {
  switch (block.type) {
    case "heading": {
      const cls = block.level === 2 ? "mt-8 text-xl font-bold text-foreground" : block.level === 3 ? "mt-6 text-lg font-semibold text-foreground" : "mt-5 text-base font-semibold text-foreground";
      const Tag = (`h${block.level}` as "h2" | "h3" | "h4");
      return <Tag className={cls}><Inline text={block.text} /></Tag>;
    }
    case "paragraph":
      return <p className="mt-4 leading-7"><Inline text={block.text} /></p>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={`mt-4 space-y-1.5 pl-6 leading-7 ${block.ordered ? "list-decimal" : "list-disc"}`}>
          {block.items.map((it, i) => (
            <li key={i}><Inline text={it} /></li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return <blockquote className="mt-4 border-l-4 border-[#ff6a00]/60 pl-4 italic"><Inline text={block.text} /></blockquote>;
    case "code":
      return <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-3 text-sm"><code>{block.text}</code></pre>;
    case "rule":
      return <hr className="my-6 border-border" />;
    case "image": {
      const src = safeUrl(block.src);
      if (!src) return null;
      return (
        <figure className="mt-5">
          <img src={src} alt={block.alt} loading="lazy" decoding="async" className="w-full rounded-xl border border-border" />
          {block.alt ? <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">{block.alt}</figcaption> : null}
        </figure>
      );
    }
  }
}

export function BlogMarkdown({ markdown }: { markdown: string }) {
  const blocks = parseMarkdown(markdown);
  return (
    <div className="text-base text-muted-foreground">
      {blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </div>
  );
}
