import { splitUnicodeEmoji } from '../../utils/twemoji';
import { Twemoji, UnicodeEmojiText } from './Twemoji';
import { parseCustomEmojiTokens } from '@backspace/shared/src/emojis';
import { CustomEmoji } from './CustomEmoji';
import React, { createContext, useContext } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import type { Components } from 'react-markdown';
import { MassMentionBadge } from './MassMentionBadge';
import { MentionBadge } from './MentionBadge';
import { remarkEmojiShortcodes } from '../../utils/remarkEmojiShortcodes';
import { useEmojiShortcodeNames } from '../../utils/emojiShortcodes';
import { splitMentions } from '../../utils/mentionTokens';

// ─── Remark Plugin: Tag Bare Fenced Blocks ─────────────────────────────────
// react-markdown v9 removed the `inline` prop from <code>. Fenced blocks
// without a language hint have no className, making them indistinguishable
// from inline code. This plugin assigns `lang: 'text'` to bare fenced blocks
// so that `className="language-text"` is always present on block-level code.

interface MdastNode {
  type: string;
  lang?: string | null;
  children?: MdastNode[];
  value?: string;
  url?: string;
  alt?: string;
  title?: string | null;
  label?: string;
  identifier?: string;
  data?: { hName: string; hProperties: Record<string, string> };
}

function remarkDefaultCodeLang() {
  return (tree: MdastNode) => {
    walkTree(tree);
  };
}

function walkTree(node: MdastNode) {
  if (node.type === 'code' && !node.lang) {
    node.lang = 'text';
  }
  if (node.children) {
    for (const child of node.children) {
      walkTree(child);
    }
  }
}

// ─── Pre-processing: Mention Tokens ─────────────────────────────────────────
// remark-parse mangles <@userId> (treats as autolink or escapes the angle
// brackets) before remark plugins can see the text nodes. We solve this by
// converting mention tokens to standard markdown links BEFORE the parser
// runs. The `a` component override then detects the mention:// scheme (a
// user) and the mass-mention:// scheme (`everyone`, `here`, or `&` and a role
// id). Code spans and fenced blocks are kept as-is by the shared token scan
// (utils/mentionTokens.ts), the same scan the reply preview, the mention
// highlight, the composer and the alert rule use.

function preprocessMentions(raw: string): string {
  return splitMentions(raw).map((part) => {
    switch (part.kind) {
      case 'text': return part.text;
      case 'user': return `[@${part.userId}](mention://${part.userId})`;
      case 'role': return `[@&${part.roleId}](mass-mention://&${part.roleId})`;
      case 'everyone': return `[@${part.keyword}](mass-mention://${part.keyword})`;
    }
  }).join('');
}

// ─── URL Transform: Allow mention:// Scheme ─────────────────────────────────
// react-markdown's defaultUrlTransform strips URLs with unknown protocols.
// Internal mention schemes reach the badge renderer; neither opens an external URL.

function urlTransform(url: string): string {
  if (url.startsWith('custom-emoji:')) return url;
  if (url.startsWith('mention://') || url.startsWith('mass-mention://')) return url;
  return defaultUrlTransform(url);
}

// ─── Custom Theme (Aether Drift) ──────────────────────────────────────────
// Based on One Dark, tuned to match Aether Drift's elevated surface aesthetic.

const aetherTheme = {
  ...themes.oneDark,
  plain: {
    ...themes.oneDark.plain,
    backgroundColor: 'rgb(var(--bg-elevated))',
    color: 'rgb(var(--text-message))',
  },
};

// ─── Markdown Component Overrides ──────────────────────────────────────────

const REMARK_PLUGINS = [remarkGfm, remarkDefaultCodeLang, remarkEmojiShortcodes];

function CodeBlock({ language, code }: { language: string; code: string }) {
  // 'text' means a bare fenced block with no language — render without highlighting
  if (language === 'text') {
    return (
      <pre className="mt-1 p-3 bg-surface-elevated border border-white/[0.06] rounded text-[0.875rem] leading-[1.125rem] font-mono overflow-x-auto whitespace-pre">
        <code>{code}</code>
      </pre>
    );
  }

  return (
    <Highlight theme={aetherTheme} code={code} language={language}>
      {({ style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className="mt-1 rounded border border-white/[0.06] text-[0.875rem] leading-[1.125rem] font-mono overflow-x-auto"
          style={{ ...style, padding: '0.625rem 0.75rem', margin: 0 }}
        >
          {tokens.map((line, i) => {
            const lineProps = getLineProps({ line });
            return (
              <div key={i} {...lineProps} style={{ ...lineProps.style, minHeight: '1.125rem' }}>
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </div>
            );
          })}
        </pre>
      )}
    </Highlight>
  );
}

const MemoizedCodeBlock = React.memo(CodeBlock);

// ─── Mentions: Channel Context ─────────────────────────────────────────────
// The component overrides below are built once and shared by every message,
// so the channel a message belongs to reaches its mention badges through
// context rather than through the overrides.

const MentionChannelContext = createContext<string | null>(null);

/** A `mass-mention://` target: `everyone`, `here`, or `&` and a role id. */
function ChannelMassMentionBadge({ target }: { target: string }) {
  const channelId = useContext(MentionChannelContext);
  if (target.startsWith('&')) return <MassMentionBadge roleId={target.slice(1)} channelId={channelId} />;
  if (target === 'everyone' || target === 'here') return <MassMentionBadge keyword={target} channelId={channelId} />;
  return <>{'@' + target}</>;
}

function ChannelMentionBadge({ userId }: { userId: string }) {
  const channelId = useContext(MentionChannelContext);
  return <MentionBadge userId={userId} channelId={channelId} />;
}

function buildComponents(): Components {
  return {
    // Paragraphs → spans to avoid block nesting issues in chat messages
    p: ({ children }) => <span className="block">{children}</span>,

    span: ({ node, children }) => {
      const unicode = node?.properties?.dataUnicodeEmoji;
      if (typeof unicode === 'string') return <Twemoji emoji={unicode} />;
      const token = node?.properties?.dataCustomEmoji;
      const parts = typeof token === 'string' ? parseCustomEmojiTokens(token) : [];
      const part = parts[0];
      return parts.length === 1 && part?.type === 'emoji' ? <CustomEmoji name={part.name} url={part.url} /> : <span>{children}</span>;
    },

    // Links & Mentions
    // remark-parse autolinks <@userId> into mailto:@userId before plugins run,
    // so we intercept that pattern here instead of using a remark plugin.
    a: ({ href, title, children }) => {
      if (href?.startsWith('custom-emoji:')) return <>{children}</>;
      if (href?.startsWith('mass-mention://')) {
        return <ChannelMassMentionBadge target={href.slice('mass-mention://'.length)} />;
      }
      if (href?.startsWith('mention://')) {
        return <ChannelMentionBadge userId={href.slice('mention://'.length)} />;
      }
      const mentionMatch = href?.match(/^(?:mailto:)?@([a-zA-Z0-9_-]+)$/);
      if (mentionMatch) {
        return <ChannelMentionBadge userId={mentionMatch[1]!} />;
      }
      return (
        <a
          href={href}
          title={title}
          target="_blank"
          rel="noopener noreferrer"
          className="text-txt-link hover:underline"
        >
          {children}
        </a>
      );
    },

    // Fenced code blocks (have className from our remark plugin) vs inline code
    code: ({ className, children, ...rest }) => {
      const match = /language-(\w+)/.exec(className || '');
      if (match) {
        const code = String(children).replace(/\n$/, '');
        return <MemoizedCodeBlock language={match[1]!} code={code} />;
      }
      // Inline code
      return (
        <code
          className="px-[6px] py-px bg-[#111115] border border-border-soft rounded text-[13.5px] font-mono text-accent-lavender"
          {...rest}
        >
          {children}
        </code>
      );
    },

    // Override <pre> to be a minimal wrapper — the CodeBlock handles all styling
    pre: ({ children }) => <>{children}</>,

    // Bold / Italic / Strikethrough
    strong: ({ children }) => <strong className="font-bold text-txt-primary">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    del: ({ children }) => <del className="line-through text-txt-secondary">{children}</del>,

    // Blockquotes
    blockquote: ({ children }) => (
      <blockquote className="pl-3 border-l-[3px] border-interactive-muted my-0.5">
        {children}
      </blockquote>
    ),

    // Lists
    ul: ({ children }) => <ul className="list-disc pl-6 my-0.5 space-y-0.5">{children}</ul>,
    ol: ({ children }) => <ol className="list-decimal pl-6 my-0.5 space-y-0.5">{children}</ol>,
    li: ({ children }) => <li>{children}</li>,

    // Headings — Discord renders these with slightly larger/bolder text
    h1: ({ children }) => <div className="text-[1.5rem] font-bold text-txt-primary mt-2 mb-1">{children}</div>,
    h2: ({ children }) => <div className="text-[1.25rem] font-bold text-txt-primary mt-2 mb-1">{children}</div>,
    h3: ({ children }) => <div className="text-[1.1rem] font-bold text-txt-primary mt-1 mb-0.5">{children}</div>,

    // Horizontal rules
    hr: () => <hr className="border-border-soft my-2" />,

    // Images (in markdown content — not attachments)
    img: ({ src, alt }) => (
      <div className="mt-1 max-w-[400px]">
        <img
          src={src}
          alt={alt ?? ''}
          className="max-w-full max-h-[300px] rounded-md"
          loading="lazy"
          referrerPolicy="no-referrer"
          crossOrigin="anonymous"
        />
      </div>
    ),

    // Tables (GFM)
    table: ({ children }) => (
      <div className="overflow-x-auto my-1">
        <table className="border-collapse text-[0.875rem]">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="border-b border-border-soft">{children}</thead>,
    tbody: ({ children }) => <tbody>{children}</tbody>,
    tr: ({ children }) => <tr className="border-b border-white/[0.06]">{children}</tr>,
    th: ({ children }) => <th className="px-3 py-1.5 text-left text-txt-primary font-semibold">{children}</th>,
    td: ({ children }) => <td className="px-3 py-1.5">{children}</td>,
  };
}

// Build once and reuse — the components object is static
const MARKDOWN_COMPONENTS = buildComponents();

// ─── Public Component ──────────────────────────────────────────────────────

interface MarkdownRendererProps {
  content: string;
  /**
   * The channel the content was written in; `<@id>` mentions resolve among
   * that channel's people (see `MentionBadge`). Omitted for text that belongs
   * to no channel, where a mention cannot be resolved.
   */
  channelId?: string | null;
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({ content, channelId = null }: MarkdownRendererProps) {
  useEmojiShortcodeNames();
  const parts = parseCustomEmojiTokens(content);
  const native = parts.flatMap(p => p.type === 'text' ? splitUnicodeEmoji(p.text).map((text, i) => ({ text, emoji: i % 2 === 1 })).filter(x => x.text.replace(/\u200b/g, '').trim()) : []);
  const count = native.length + parts.filter(p => p.type === 'emoji').length;
  if (count >= 1 && count <= 27 && native.every(x => x.emoji)) {
    return <span style={{ fontSize: 48 }}>{parts.map((p, i) => p.type === 'emoji' ? <CustomEmoji key={i} name={p.name} url={p.url} size={48} /> : <UnicodeEmojiText key={i} text={p.text} size={48} />)}</span>;
  }
  const tokens: string[] = [];
  let prefix = 'CUSTOMEMOJIPLACEHOLDER';
  while (content.toUpperCase().includes(prefix)) prefix += 'X';
  const escaped = new Set<number>();
  const source = preprocessMentions(content.replace(/(\\*)<:[^<>]*>/g, (match, slashes: string) => {
    const token = match.slice(slashes.length);
    let index = tokens.findIndex((existing, i) => existing === token && escaped.has(i) === Boolean(slashes.length % 2));
    if (index === -1) index = tokens.push(token) - 1;
    if (slashes.length % 2) escaped.add(index);
    return slashes + `${prefix}${index}END`;
  }));
  const pattern = new RegExp(`${prefix}(\\d+)END`, 'gi');
  const restore = (value: string, plain = false) => value.replace(pattern, (_, i: string) => {
    const token = tokens[Number(i)] ?? '';
    const part = parseCustomEmojiTokens(token)[0];
    return plain && !escaped.has(Number(i)) && part?.type === 'emoji' ? `:${part.name}:` : token;
  });
  function remarkCustomEmojis() {
    return (tree: MdastNode) => {
      function visit(node: MdastNode, blocked = false) {
        blocked ||= ['link', 'linkReference', 'image', 'imageReference', 'code', 'inlineCode'].includes(node.type);
        if (node.url !== undefined) node.url = restore(node.url);
        if (node.title != null) node.title = restore(node.title);
        if (node.label !== undefined) node.label = restore(node.label);
        if (node.identifier !== undefined) node.identifier = restore(node.identifier);
        if (node.alt !== undefined) node.alt = restore(node.alt, true);
        if (node.value !== undefined) node.value = restore(node.value, blocked && node.type === 'text');
        if (!node.children) return;
        node.children = node.children.flatMap(child => {
          if (child.type !== 'text' || !child.value || blocked) { visit(child, blocked); return [child]; }
          const children: MdastNode[] = [];
          let cursor = 0;
          for (const match of child.value.matchAll(pattern)) {
            const index = Number(match[1]);
            children.push({ type: 'text', value: child.value.slice(cursor, match.index) });
            const token = tokens[index] ?? '';
            const part = parseCustomEmojiTokens(token)[0];
            children.push(!escaped.has(index) && part?.type === 'emoji' ? { type: 'customEmoji', data: { hName: 'span', hProperties: { dataCustomEmoji: token } }, children: [] } : { type: 'text', value: token });
            cursor = match.index + match[0].length;
          }
          children.push({ type: 'text', value: child.value.slice(cursor) });
          return children.flatMap(part => part.type === 'text' && part.value
            ? splitUnicodeEmoji(part.value).map((value, i): MdastNode => i % 2
              ? { type: 'unicodeEmoji', data: { hName: 'span', hProperties: { dataUnicodeEmoji: value } }, children: [] }
              : { type: 'text', value })
            : [part]);
        });
      }
      visit(tree);
    };
  }
  return (
    <MentionChannelContext.Provider value={channelId}>
      <ReactMarkdown remarkPlugins={[...REMARK_PLUGINS, remarkCustomEmojis]} components={MARKDOWN_COMPONENTS} urlTransform={urlTransform}>
        {source}
      </ReactMarkdown>
    </MentionChannelContext.Provider>
  );
});
