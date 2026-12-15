// SPDX-License-Identifier: Apache-2.0

//! Decode posts with mfm-rs. Borrow the input until the last node has
//! crossed into QuickJS, so neither a second Rust tree nor a JSON buffer
//! lives alongside the parser's tree.

use mfm_rs::{Node, NodeKind, Parser};
use nsh_core::{
    element::{JsHost, JsOwned, PropError, Ret, TsTypes},
    prelude::*,
};
use std::{cell::Cell, time::Instant};

/// Aggregate measurements for the calling JS thread. No post text is retained.
#[derive(Clone, Copy, Default, JsObject)]
pub struct MfmStats {
    pub parses: usize,
    pub bytes: usize,
    pub nodes: usize,
    pub fallbacks: usize,
    pub parse_us: f64,
    pub transfer_us: f64,
}

thread_local! {
    static STATS: Cell<MfmStats> = Cell::new(MfmStats::default());
}

/// Full posts and simple display names, using the same parser and bridge.
#[module]
pub struct PhoenixMfm;

#[module]
impl PhoenixMfm {
    /// Parse once on demand. A resource limit returns the original readable text.
    pub fn parse(text: String, plain: bool) -> MfmInput {
        MfmInput { text, plain }
    }

    /// Cumulative parse and direct AST conversion time in microseconds.
    pub fn stats() -> MfmStats {
        STATS.get()
    }
}

pub struct MfmInput {
    text: String,
    plain: bool,
}

impl MfmInput {
    fn parse(&self) -> Result<Vec<Node<'_>>, mfm_rs::ParseError> {
        // The site accepts 20,000 scalars per note. Keep room for four-byte
        // characters while bounding pathological backtracking on the UI thread.
        let parser = Parser::default()
            .max_bytes(80_000)
            .max_nodes(20_000)
            .max_work(4 << 20);
        if self.plain {
            parser.parse_simple(&self.text)
        } else {
            parser.parse(&self.text)
        }
    }
}

impl Ret for MfmInput {
    fn ts_type(types: &mut TsTypes) -> String {
        let name = types.declare("MfmNode", |_| {
            r#"export type MfmNode =
  | { kind: "text" | "unicodeEmoji" | "emojiCode" | "inlineCode" | "mathInline" | "mathBlock" | "hashtag"; text: string }
  | { kind: "bold" | "italic" | "small" | "strike" | "plain" | "quote" | "center"; children: MfmNode[] }
  | { kind: "blockCode"; text: string; lang?: string }
  | { kind: "search"; text: string; query: string }
  | { kind: "mention"; text: string; username: string; host?: string }
  | { kind: "url"; url: string; brackets: boolean }
  | { kind: "link"; url: string; silent: boolean; children: MfmNode[] }
  | { kind: "fn"; name: string; args?: {key: string; value?: string}[]; children: MfmNode[] };"#.into()
        });
        format!("{name}[]")
    }

    fn into_js(self, host: &dyn JsHost) -> Result<JsOwned<'_>, PropError> {
        let start = Instant::now();
        let parsed = self.parse();
        let parsed_at = Instant::now();
        let mut count = 0;
        let nodes = match &parsed {
            Ok(tree) => encode(host, tree, &mut count)?,
            Err(_) => {
                let text = object(host, "text")?;
                string(&text, host, "text", &self.text)?;
                array(host, vec![text])?
            }
        };
        let transfer = parsed_at.elapsed();
        let mut stats = STATS.get();
        stats.parses += 1;
        stats.bytes += self.text.len();
        stats.nodes += count;
        stats.fallbacks += usize::from(parsed.is_err());
        stats.parse_us += parsed_at.duration_since(start).as_secs_f64() * 1e6;
        stats.transfer_us += transfer.as_secs_f64() * 1e6;
        STATS.set(stats);
        Ok(nodes)
    }
}

fn object<'h>(host: &'h dyn JsHost, kind: &str) -> Result<JsOwned<'h>, PropError> {
    let out = JsOwned::new(host, host.new_object()?);
    string(&out, host, "kind", kind)?;
    Ok(out)
}

fn string(obj: &JsOwned<'_>, host: &dyn JsHost, name: &str, value: &str) -> Result<(), PropError> {
    host.set_field(obj.get().raw(), name, host.new_string(value)?)
}

fn array<'h>(host: &'h dyn JsHost, items: Vec<JsOwned<'h>>) -> Result<JsOwned<'h>, PropError> {
    // Keep every reference owned until the host takes the whole array.
    // An error building a later sibling drops all the earlier ones.
    let raw = items.into_iter().map(JsOwned::into_raw).collect();
    Ok(JsOwned::new(host, host.new_array(raw)?))
}

fn encode<'h>(
    host: &'h dyn JsHost,
    nodes: &[Node<'_>],
    count: &mut usize,
) -> Result<JsOwned<'h>, PropError> {
    use NodeKind::*;

    *count += nodes.len();
    let mut items = Vec::with_capacity(nodes.len());
    for node in nodes {
        let (kind, text): (_, Option<&str>) = match &node.kind {
            Text(value) => ("text", Some(value)),
            UnicodeEmoji(value) => ("unicodeEmoji", Some(value)),
            EmojiCode(name) => ("emojiCode", Some(name)),
            InlineCode(code) => ("inlineCode", Some(code)),
            CodeBlock { code, .. } => ("blockCode", Some(code)),
            MathInline(formula) => ("mathInline", Some(formula)),
            MathBlock(formula) => ("mathBlock", Some(formula)),
            Hashtag(tag) => ("hashtag", Some(tag)),
            Mention { acct, .. } => ("mention", Some(acct)),
            Search { content, .. } => ("search", Some(content)),
            Quote(_) => ("quote", None),
            Center(_) => ("center", None),
            Bold(_) => ("bold", None),
            Small(_) => ("small", None),
            Italic(_) => ("italic", None),
            Strike(_) => ("strike", None),
            Plain(_) => ("plain", None),
            Url { .. } => ("url", None),
            Link { .. } => ("link", None),
            Fn { .. } => ("fn", None),
        };
        let obj = object(host, kind)?;
        let raw = obj.get().raw();
        if let Some(s) = text {
            string(&obj, host, "text", s)?;
        }
        match &node.kind {
            Mention {
                username,
                host: domain,
                ..
            } => {
                string(&obj, host, "username", username)?;
                if let Some(domain) = domain {
                    string(&obj, host, "host", domain)?;
                }
            }
            CodeBlock {
                lang: Some(lang), ..
            } => string(&obj, host, "lang", lang)?,
            Search { query, .. } => string(&obj, host, "query", query)?,
            Url { url, brackets } => {
                string(&obj, host, "url", url)?;
                host.set_field(raw, "brackets", host.new_bool(*brackets))?;
            }
            Link { url, silent, .. } => {
                string(&obj, host, "url", url)?;
                host.set_field(raw, "silent", host.new_bool(*silent))?;
            }
            Fn { name, args, .. } => {
                string(&obj, host, "name", name)?;
                if !args.is_empty() {
                    // Argument names are untrusted data, never JS object keys.
                    let mut list = Vec::with_capacity(args.len());
                    for arg in args {
                        let field = JsOwned::new(host, host.new_object()?);
                        string(&field, host, "key", arg.key)?;
                        if let Some(value) = arg.value {
                            string(&field, host, "value", value)?;
                        }
                        list.push(field);
                    }
                    host.set_field(raw, "args", array(host, list)?.into_raw())?;
                }
            }
            _ => {}
        }
        if text.is_none() && !matches!(node.kind, Url { .. }) {
            let children = encode(host, node.children(), count)?;
            host.set_field(raw, "children", children.into_raw())?;
        }
        items.push(obj);
    }
    array(host, items)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_modes_and_limits() {
        let full = PhoenixMfm::parse("$[ruby **東京** とうきょう] :camp:".into(), false);
        let tree = full.parse().unwrap();
        assert!(matches!(tree[0].kind, NodeKind::Fn { name: "ruby", .. }));
        assert!(matches!(tree[0].children()[0].kind, NodeKind::Bold(_)));
        assert!(matches!(tree[2].kind, NodeKind::EmojiCode("camp")));
        let simple = PhoenixMfm::parse("**東京** :camp:".into(), true);
        let names = simple.parse().unwrap();
        assert!(matches!(names[0].kind, NodeKind::Text(_)));
        assert!(matches!(names[1].kind, NodeKind::EmojiCode("camp")));
        assert!(
            PhoenixMfm::parse("树".repeat(20_000), false)
                .parse()
                .is_ok()
        );
        assert!(matches!(
            PhoenixMfm::parse("🌟".repeat(20_001), false).parse(),
            Err(mfm_rs::ParseError::InputTooLong)
        ));
    }
}
