import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { Column, Container, EmailDocument, Heading, Hr, Link, Row, Section, Text, safeEmailLink } from "./primitives";

/**
 * Server-route-safe serialization of our fixed, authored email JSX only.
 *
 * This is NOT a general React renderer or a consumer of arbitrary HTML.
 * Next's App Router server build does not support importing react-dom/server
 * directly. Keep the two email templates declarative, but walk a tiny fixed
 * vocabulary of our own pure presentation components and inert HTML tags.
 * Every text node and attribute is escaped. Unknown values, tag/attribute
 * names, component functions and styles fail closed; never interpret text.
 */
const htmlEscapes: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;",
};
const escape = (value: string) => value.replace(/[&<>"']/g, character => htmlEscapes[character]);
const invalid = (): never => { throw new Error("Unsupported static email markup."); };

type Props = Record<string, unknown>;
function ownDataEntries(value: unknown): [string, unknown][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const entries: [string, unknown][] = [];
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    // Ignore React's non-enumerable internal key warning accessor. Never call
    // any getter or treat an inherited property as a template attribute.
    if (!descriptor?.enumerable) continue;
    if (typeof key !== "string" || !("value" in descriptor)) return invalid();
    entries.push([key, descriptor.value]);
  }
  return entries;
}
const allowed = (list: string) => new Set(list.split(" ").filter(Boolean));
const styles = allowed(
  "backgroundColor border borderLeft borderTop borderRadius color colorScheme supportedColorSchemes " +
  "display fontFamily fontSize fontWeight height letterSpacing lineHeight margin marginBottom marginLeft " +
  "marginRight marginTop maxHeight maxWidth opacity overflow padding paddingLeft textAlign textDecoration " +
  "textDecorationLine textTransform verticalAlign whiteSpace width",
);
const unitless = allowed("fontWeight lineHeight opacity");
function inlineStyle(value: unknown): string {
  if (value === undefined || value === null) return "";
  const declarations: string[] = [];
  for (const [name, raw] of ownDataEntries(value)) {
    if (!styles.has(name)) return invalid();
    if (raw === null || raw === undefined || raw === "") continue;
    let css: string;
    if (typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) <= 10_000) {
      css = String(raw) + (raw !== 0 && !unitless.has(name) ? "px" : "");
    } else if (typeof raw === "string" && raw.length <= 400 && /^[A-Za-z0-9 .,#%'"_-]+$/.test(raw)) {
      // Authored lengths, colours, font stacks, keywords and border values.
      // No function, URL, colon, semicolon, escape, CSS comment or markup.
      css = raw.trim();
    } else {
      return invalid();
    }
    if (css) declarations.push(name.replace(/[A-Z]/g, char => "-" + char.toLowerCase()) + ":" + css);
  }
  return declarations.join(";");
}

// Element attributes are permitted on specific tags only; e.g. no event
// handlers, raw HTML, IDs, external image/resource loading or meta refresh.
const tags = new Map(Object.entries({
  html: allowed("lang dir"),
  head: allowed(""),
  meta: allowed("charSet httpEquiv name content"),
  body: allowed("style"),
  div: allowed("aria-hidden style"),
  table: allowed("role border cellPadding cellSpacing width align style"),
  tbody: allowed("style"),
  tr: allowed("style"),
  td: allowed("style"),
  p: allowed("style"),
  h1: allowed("style"),
  h2: allowed("style"),
  h3: allowed("style"),
  hr: allowed("style"),
  span: allowed("style"),
  strong: allowed("style"),
  a: allowed("href target rel style"),
}));
const attrNames: Record<string, string> = { httpEquiv: "http-equiv" };
const fixedValues = new Map<string, ReadonlySet<string>>([
  ["lang", new Set(["en"])], ["dir", new Set(["ltr"])],
  ["charSet", new Set(["utf-8"])], ["httpEquiv", new Set(["Content-Type"])],
  ["name", allowed("viewport x-apple-disable-message-reformatting color-scheme supported-color-schemes")],
  ["content", new Set(["text/html; charset=UTF-8", "width=device-width, initial-scale=1", "light"])],
  ["aria-hidden", new Set(["true"])], ["role", new Set(["presentation"])],
  ["width", new Set(["100%"])], ["align", new Set(["center"])],
  ["target", new Set(["_blank"])], ["rel", new Set(["noopener noreferrer"])],
]);
function attribute(name: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  let result: string;
  if (name === "style") {
    result = inlineStyle(value);
    if (!result) return "";
  } else if (name === "href") {
    if (typeof value !== "string" || value.length > 4_096) return invalid();
    const link = safeEmailLink(value);
    if (!link) return invalid();
    result = link;
  } else if (name === "border" || name === "cellPadding" || name === "cellSpacing") {
    if (value !== 0) return invalid();
    result = "0";
  } else {
    if (typeof value !== "string" || !fixedValues.get(name)?.has(value)) return invalid();
    result = value;
  }
  return " " + (attrNames[name] ?? name) + '="' + escape(result) + '"';
}
type Primitive = { keys: ReadonlySet<string>; build: (props: Props) => ReactNode };
// A function supplied by template data is NEVER called. Only these imported
// pure presentation builders may be expanded, after validating their props.
function known<P extends object>(component: (props: P) => ReactNode, extra = "", children = true): Primitive {
  return {
    keys: allowed("style" + (children ? " children" : "") + " " + extra),
    build: props => component(props as P),
  };
}
const primitives = new Map<unknown, Primitive>([
  [EmailDocument, known(EmailDocument, "preview")],
  [Container, known(Container)], [Section, known(Section)],
  [Row, known(Row)], [Column, known(Column)], [Text, known(Text)],
  [Heading, known(Heading, "as")], [Hr, known(Hr, "", false)], [Link, known(Link, "href")],
]);
function checkedPrimitiveProps(type: unknown, primitive: Primitive, props: Props): Props {
  const checked: Props = Object.create(null);
  for (const [name, value] of ownDataEntries(props)) {
    if (!primitive.keys.has(name)) return invalid();
    if (name === "style") {
      inlineStyle(value);
      // Builders destructure/spread style. Supply only validated own data,
      // never a hidden or inherited style getter.
      checked.style = value === undefined || value === null ? undefined
        : Object.assign(Object.create(null), Object.fromEntries(ownDataEntries(value)));
      continue;
    }
    if (name === "preview" && typeof value !== "string") return invalid();
    if (name === "href" && (typeof value !== "string" || value.length > 4_096)) return invalid();
    if (name === "as" && value !== undefined && value !== "h1" && value !== "h2" && value !== "h3") return invalid();
    checked[name] = value;
  }
  if (type === EmailDocument && typeof checked.preview !== "string") return invalid();
  if (type === Link && typeof checked.href !== "string") return invalid();
  return checked;
}

function nodeMarkup(node: unknown, depth: number, budget: { remaining: number }): string {
  // The real templates are a few hundred nodes, at most ~25 levels deep.
  // Bounds also prevent accidental recursion/cycles or runaway template data.
  if (--budget.remaining < 0 || depth > 64) return invalid();
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") {
    if (typeof node === "number" && !Number.isFinite(node)) return invalid();
    const text = String(node);
    if (text.length > 8_192) return invalid();
    return escape(text);
  }
  if (Array.isArray(node)) return node.map(child => nodeMarkup(child, depth + 1, budget)).join("");
  if (!isValidElement<Props>(node)) return invalid();
  const { type, props } = node;
  if (type === Fragment) {
    const entries = ownDataEntries(props);
    if (entries.some(([key]) => key !== "children")) return invalid();
    return nodeMarkup(entries.find(([key]) => key === "children")?.[1], depth + 1, budget);
  }
  const primitive = primitives.get(type);
  if (primitive) return nodeMarkup(primitive.build(checkedPrimitiveProps(type, primitive, props)), depth + 1, budget);

  if (typeof type !== "string") return invalid();
  const keys = tags.get(type);
  if (!keys) return invalid();
  let attributes = "";
  let children: unknown;
  let blankTarget = false, safeRel = false;
  for (const [name, value] of ownDataEntries(props)) {
    if (name === "children") children = value;
    else if (keys.has(name)) {
      if (name === "target") blankTarget = value === "_blank";
      if (name === "rel") safeRel = value === "noopener noreferrer";
      attributes += attribute(name, value);
    }
    else return invalid();
  }
  if (type === "a" && blankTarget && !safeRel) return invalid();
  if (type === "meta" || type === "hr") {
    if (children !== undefined && children !== null) return invalid();
    return "<" + type + attributes + "/>";
  }
  return "<" + type + attributes + ">" + nodeMarkup(children, depth + 1, budget) + "</" + type + ">";
}

/** Both production and preview render their authored root template directly.
 * Plaintext is authored separately; the provider receives HTML and text only. */
export function renderEmail(element: ReactElement): string {
  if (!isValidElement(element) || element.type !== EmailDocument) return invalid();
  return "<!doctype html>" + nodeMarkup(element, 0, { remaining: 2_000 });
}
