use std::collections::HashMap;
use std::io::{Cursor, Read};
use std::sync::LazyLock;

use base64::{Engine as _, engine::general_purpose};
use quick_xml::Reader;
use quick_xml::events::Event;
use regex::Regex;
use zip::ZipArchive;

use crate::common::api_error::ApiError;

use super::dto::EpubExtractionDto;
use crate::assets::entities::asset::Asset;
use crate::assets::utils::image_mime::sniff_image_mime;
use crate::assets::value_objects::asset_id::AssetId;

const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;

struct ManifestItem {
    href: String,
    media_type: String,
}

struct OpfPackage {
    manifest: HashMap<String, ManifestItem>,
    spine: Vec<String>,
    title: Option<String>,
    authors: Option<String>,
    date: Option<String>,
}

/// An EPUB's HTML, whose images reference `images` as `amber-asset:<id>` srcs not yet stored.
pub struct EpubExtraction {
    pub dto: EpubExtractionDto,
    pub images: Vec<Asset>,
}

pub fn extract_epub_html(bytes: Vec<u8>) -> Result<EpubExtraction, ApiError> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(|_| invalid_epub_error())?;

    let container_xml =
        read_entry_text(&mut archive, "META-INF/container.xml").ok_or_else(invalid_epub_error)?;
    let opf_path = find_opf_path(&container_xml).ok_or_else(invalid_epub_error)?;

    let opf_xml = read_entry_text(&mut archive, &opf_path).ok_or_else(invalid_epub_error)?;
    let opf_dir = parent_dir(&opf_path);

    let package = parse_opf(&opf_xml).ok_or_else(invalid_epub_error)?;

    if package.spine.is_empty() {
        return Err(no_content_error());
    }

    let mut resource_media_types: HashMap<String, String> = HashMap::new();
    for item in package.manifest.values() {
        let resolved = resolve_path(&opf_dir, &item.href);
        resource_media_types.insert(resolved, item.media_type.clone());
    }

    let chapter_paths: Vec<Option<String>> = package
        .spine
        .iter()
        .map(|idref| {
            package
                .manifest
                .get(idref)
                .map(|item| resolve_path(&opf_dir, &item.href))
        })
        .collect();
    let chapter_numbers: HashMap<&str, usize> = chapter_paths
        .iter()
        .enumerate()
        .filter_map(|(index, path)| path.as_deref().map(|path| (path, index + 1)))
        .collect();

    let mut html = String::new();
    let mut chapter_count = 0usize;
    let mut images: Vec<Asset> = Vec::new();

    for (index, chapter_path) in chapter_paths.iter().enumerate() {
        let Some(chapter_path) = chapter_path else {
            continue;
        };
        let Some(chapter_bytes) = read_entry_bytes(&mut archive, chapter_path) else {
            continue;
        };
        let chapter_text = String::from_utf8_lossy(&chapter_bytes).into_owned();
        let body = extract_body(&chapter_text);
        let chapter_dir = parent_dir(chapter_path);
        let inlined = localize_images(
            &body,
            &chapter_dir,
            &mut archive,
            &resource_media_types,
            &mut images,
        );
        let number = index + 1;
        let scoped = scope_chapter_links(&inlined, number, &chapter_dir, &chapter_numbers);
        html.push_str(&format!(
            "<div id=\"{}\">\n{scoped}</div>\n",
            chapter_id(number)
        ));
        chapter_count += 1;
    }

    if html.trim().is_empty() {
        return Err(no_content_error());
    }

    Ok(EpubExtraction {
        dto: EpubExtractionDto {
            title: package.title,
            authors: package.authors,
            publication_date: package.date,
            html,
            chapter_count,
        },
        images,
    })
}

fn invalid_epub_error() -> ApiError {
    ApiError::new("invalid-epub".to_string())
}

fn no_content_error() -> ApiError {
    ApiError::new("no-content".to_string())
}

fn find_opf_path(container_xml: &str) -> Option<String> {
    let mut reader = Reader::from_str(container_xml);
    reader.config_mut().trim_text(true);

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) | Ok(Event::Empty(e)) => {
                if e.local_name().as_ref() == "rootfile" {
                    for attr in e.attributes().flatten() {
                        if attr.key.local_name().as_ref() == "full-path" {
                            return Some(attr.value.into_owned());
                        }
                    }
                }
            }
            Ok(Event::Eof) => return None,
            Err(_) => return None,
            _ => {}
        }
    }
}

fn parse_opf(opf_xml: &str) -> Option<OpfPackage> {
    let mut reader = Reader::from_str(opf_xml);
    reader.config_mut().trim_text(true);

    let mut manifest = HashMap::new();
    let mut spine = Vec::new();
    let mut title: Option<String> = None;
    let mut creators: Vec<String> = Vec::new();
    let mut date: Option<String> = None;
    let mut capture: Option<&'static str> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => match e.local_name().as_ref() {
                "title" => capture = Some("title"),
                "creator" => capture = Some("creator"),
                "date" => capture = Some("date"),
                "item" => process_manifest_item(&e, &mut manifest),
                "itemref" => process_spine_itemref(&e, &mut spine),
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.local_name().as_ref() {
                "item" => process_manifest_item(&e, &mut manifest),
                "itemref" => process_spine_itemref(&e, &mut spine),
                _ => {}
            },
            Ok(Event::Text(e)) => {
                if let Some(kind) = capture {
                    let text = e.to_string();
                    match kind {
                        "title" => title = Some(text),
                        "creator" => creators.push(text),
                        "date" => date = Some(text),
                        _ => {}
                    }
                }
            }
            Ok(Event::End(e)) => {
                if matches!(e.local_name().as_ref(), "title" | "creator" | "date") {
                    capture = None;
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => return None,
            _ => {}
        }
    }

    Some(OpfPackage {
        manifest,
        spine,
        title,
        authors: if creators.is_empty() {
            None
        } else {
            Some(creators.join(", "))
        },
        date,
    })
}

fn process_manifest_item(
    e: &quick_xml::events::BytesStart,
    manifest: &mut HashMap<String, ManifestItem>,
) {
    let mut id = None;
    let mut href = None;
    let mut media_type = None;

    for attr in e.attributes().flatten() {
        match attr.key.local_name().as_ref() {
            "id" => id = Some(attr.value.into_owned()),
            "href" => href = Some(attr.value.into_owned()),
            "media-type" => media_type = Some(attr.value.into_owned()),
            _ => {}
        }
    }

    if let (Some(id), Some(href)) = (id, href) {
        manifest.insert(
            id,
            ManifestItem {
                href: percent_decode(&href),
                media_type: media_type.unwrap_or_default(),
            },
        );
    }
}

fn process_spine_itemref(e: &quick_xml::events::BytesStart, spine: &mut Vec<String>) {
    for attr in e.attributes().flatten() {
        if attr.key.local_name().as_ref() == "idref" {
            spine.push(attr.value.into_owned());
        }
    }
}

fn chapter_id(number: usize) -> String {
    format!("chapter-{number}")
}

/// Prefixes a chapter's ids with its own (`chapter-N-`), as chapters often reuse them (`fn1`), and
/// points its links into this or another chapter, and its SVGs' `url(#…)`s, at the prefixed ids.
fn scope_chapter_links(
    html: &str,
    number: usize,
    chapter_dir: &str,
    chapter_numbers: &HashMap<&str, usize>,
) -> String {
    static ATTR: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i)(\s)(id|name|href|xlink:href)(\s*=\s*)(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid attribute regex")
    });
    // An SVG's gradient, clip path or marker, in an attribute or a `style`.
    static URL_REFERENCE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"url\(\s*(&quot;|['"]?)#"#).expect("valid url reference regex")
    });
    let html = URL_REFERENCE.replace_all(html, |caps: &regex::Captures| {
        format!("url({}#{}-", &caps[1], chapter_id(number))
    });
    ATTR.replace_all(&html, |caps: &regex::Captures| {
        let value = caps
            .get(4)
            .or_else(|| caps.get(5))
            .map_or("", |m| m.as_str());
        let scoped = if caps[2].to_ascii_lowercase().ends_with("href") {
            scope_href(value, number, chapter_dir, chapter_numbers)
        } else if value.is_empty() {
            None
        } else {
            Some(format!("{}-{value}", chapter_id(number)))
        };
        match scoped {
            Some(scoped) => format!(
                "{}{}{}\"{}\"",
                &caps[1],
                &caps[2],
                &caps[3],
                scoped.replace('"', "&quot;")
            ),
            None => caps[0].to_string(),
        }
    })
    .into_owned()
}

fn scope_href(
    href: &str,
    number: usize,
    chapter_dir: &str,
    chapter_numbers: &HashMap<&str, usize>,
) -> Option<String> {
    if href.is_empty() {
        return None;
    }
    let (path, fragment) = href.split_once('#').unwrap_or((href, ""));
    let target = if path.is_empty() {
        number
    } else {
        if path.contains(':') {
            return None;
        }
        let resolved = resolve_path(chapter_dir, &percent_decode(&html_unescape(path)));
        *chapter_numbers.get(resolved.as_str())?
    };
    Some(if fragment.is_empty() {
        format!("#{}", chapter_id(target))
    } else {
        format!("#{}-{fragment}", chapter_id(target))
    })
}

fn extract_body(xhtml: &str) -> String {
    let re = Regex::new(r"(?is)<body\b[^>]*>(.*)</body>").expect("valid body regex");
    match re.captures(xhtml) {
        Some(caps) => caps
            .get(1)
            .map(|m| expand_self_closing_tags(m.as_str()))
            .unwrap_or_default(),
        None => expand_self_closing_tags(xhtml),
    }
}

/// XHTML's `<a id="x"/>` is an unclosed `<a>` to the HTML parser, swallowing every following block.
fn expand_self_closing_tags(xhtml: &str) -> String {
    const VOID_ELEMENTS: &[&str] = &[
        "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param",
        "source", "track", "wbr",
    ];
    let re = Regex::new(r"<([A-Za-z][\w:.-]*)((?:\s[^<>]*?)?)\s*/>").expect("valid tag regex");
    re.replace_all(xhtml, |caps: &regex::Captures| {
        let name = &caps[1];
        if VOID_ELEMENTS.contains(&name.to_ascii_lowercase().as_str()) {
            caps[0].to_string()
        } else {
            format!("<{name}{}></{name}>", &caps[2])
        }
    })
    .into_owned()
}

fn localize_images(
    html: &str,
    chapter_dir: &str,
    archive: &mut ZipArchive<Cursor<Vec<u8>>>,
    resource_media_types: &HashMap<String, String>,
    images: &mut Vec<Asset>,
) -> String {
    let html = replace_attr(
        html,
        "img",
        "src",
        chapter_dir,
        archive,
        resource_media_types,
        images,
    );
    replace_attr(
        &html,
        "image",
        "xlink:href",
        chapter_dir,
        archive,
        resource_media_types,
        images,
    )
}

fn replace_attr(
    html: &str,
    tag: &str,
    attr: &str,
    chapter_dir: &str,
    archive: &mut ZipArchive<Cursor<Vec<u8>>>,
    resource_media_types: &HashMap<String, String>,
    images: &mut Vec<Asset>,
) -> String {
    let escaped_tag = regex::escape(tag);
    let escaped_attr = regex::escape(attr);
    let pattern = format!(
        r#"(?is)(<{}\b[^>]*\b{}=")([^"]*)(")"#,
        escaped_tag, escaped_attr
    );
    let re = Regex::new(&pattern).expect("valid attribute regex");

    let mut result = String::with_capacity(html.len());
    let mut last_end = 0;

    for caps in re.captures_iter(html) {
        let m = caps.get(0).expect("full match always present");
        result.push_str(&html[last_end..m.start()]);

        let prefix = caps.get(1).expect("prefix group present").as_str();
        let href = caps.get(2).expect("href group present").as_str();
        let suffix = caps.get(3).expect("suffix group present").as_str();

        let decoded_href = percent_decode(&html_unescape(href));
        let resolved = resolve_path(chapter_dir, &decoded_href);
        let replacement = match read_image(archive, &resolved, resource_media_types) {
            Some(EpubImage::Asset(asset)) => {
                let src = asset.id.src();
                if !images.iter().any(|image| image.id == asset.id) {
                    images.push(asset);
                }
                src
            }
            Some(EpubImage::InlineSvg(data_uri)) => data_uri,
            None => href.to_string(),
        };

        result.push_str(prefix);
        result.push_str(&replacement);
        result.push_str(suffix);
        last_end = m.end();
    }

    result.push_str(&html[last_end..]);
    result
}

enum EpubImage {
    Asset(Asset),
    // SVG is never stored as an asset; inlined, the frontend keeps it as a broken-asset data URI.
    InlineSvg(String),
}

fn read_image(
    archive: &mut ZipArchive<Cursor<Vec<u8>>>,
    path: &str,
    resource_media_types: &HashMap<String, String>,
) -> Option<EpubImage> {
    let bytes = read_entry_bytes(archive, path)?;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }

    let mime_type = sniff_image_mime(&bytes)
        .or_else(|| resource_media_types.get(path).cloned())
        .filter(|mime| mime.starts_with("image/"))?;

    if mime_type == "image/svg+xml" {
        return Some(EpubImage::InlineSvg(format!(
            "data:image/svg+xml;base64,{}",
            general_purpose::STANDARD.encode(&bytes)
        )));
    }

    Some(EpubImage::Asset(Asset {
        id: AssetId::from_bytes(&bytes),
        mime_type,
        data: bytes,
    }))
}

fn read_entry_bytes(archive: &mut ZipArchive<Cursor<Vec<u8>>>, name: &str) -> Option<Vec<u8>> {
    let mut file = archive.by_name(name).ok()?;
    let mut buf = Vec::new();
    file.read_to_end(&mut buf).ok()?;
    Some(buf)
}

fn read_entry_text(archive: &mut ZipArchive<Cursor<Vec<u8>>>, name: &str) -> Option<String> {
    read_entry_bytes(archive, name).map(|b| String::from_utf8_lossy(&b).into_owned())
}

fn resolve_path(base_dir: &str, relative: &str) -> String {
    if relative.contains("://") || relative.starts_with("data:") {
        return relative.to_string();
    }

    let mut segments: Vec<&str> = if relative.starts_with('/') {
        Vec::new()
    } else {
        base_dir.split('/').filter(|s| !s.is_empty()).collect()
    };

    for part in relative.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                segments.pop();
            }
            other => segments.push(other),
        }
    }

    segments.join("/")
}

fn parent_dir(path: &str) -> String {
    match path.rfind('/') {
        Some(idx) => path[..idx].to_string(),
        None => String::new(),
    }
}

pub(crate) fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;

    while i < bytes.len() {
        // Read as bytes, as slicing the `str` would panic inside a multi-byte character.
        if bytes[i] == b'%'
            && let Some(byte) = bytes
                .get(i + 1..i + 3)
                .and_then(|hex| std::str::from_utf8(hex).ok())
                .and_then(|hex| u8::from_str_radix(hex, 16).ok())
        {
            out.push(byte);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }

    String::from_utf8_lossy(&out).into_owned()
}

pub(crate) fn html_unescape(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use zip::write::SimpleFileOptions;

    use super::*;

    fn build_epub(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Vec::new();
        {
            let cursor = Cursor::new(&mut buf);
            let mut writer = zip::ZipWriter::new(cursor);
            let options =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
            for (name, contents) in entries {
                writer.start_file(*name, options).unwrap();
                writer.write_all(contents).unwrap();
            }
            writer.finish().unwrap();
        }
        buf
    }

    const CONTAINER_XML: &str = r#"<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#;

    fn opf(spine_items: &str, manifest_items: &str, metadata: &str) -> String {
        format!(
            r#"<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    {metadata}
  </metadata>
  <manifest>
    {manifest_items}
  </manifest>
  <spine>
    {spine_items}
  </spine>
</package>"#
        )
    }

    #[test]
    fn extract_epub_html_valid_epub_returns_html_and_metadata() {
        // Arrange

        let metadata = r#"<dc:title>My Book</dc:title><dc:creator>Jane Doe</dc:creator><dc:date>2020-01-01</dc:date>"#;
        let manifest =
            r#"<item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>"#;
        let spine = r#"<itemref idref="chap1"/>"#;
        let opf_xml = opf(spine, manifest, metadata);
        let chapter = br#"<html><body><p>Chapter 1 content</p></body></html>"#;

        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
            ("OEBPS/chapter1.xhtml", chapter),
        ]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        let extraction = result.ok().expect("expected extraction to succeed").dto;
        assert!(extraction.html.contains("Chapter 1 content"));
        assert_eq!(extraction.chapter_count, 1);
        assert_eq!(extraction.title, Some("My Book".to_string()));
        assert_eq!(extraction.authors, Some("Jane Doe".to_string()));
        assert_eq!(extraction.publication_date, Some("2020-01-01".to_string()));
    }

    #[test]
    fn extract_epub_html_self_closing_non_void_tags_expands_them() {
        // Arrange

        let manifest =
            r#"<item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>"#;
        let spine = r#"<itemref idref="chap1"/>"#;
        let opf_xml = opf(spine, manifest, "");
        let chapter =
            br#"<html><body><ol><li>One<a id="n1"/></li></ol><br/><img src="x.png" /></body></html>"#;

        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
            ("OEBPS/chapter1.xhtml", chapter),
        ]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        let html = result
            .ok()
            .expect("expected extraction to succeed")
            .dto
            .html;
        assert!(html.contains(r#"<a id="chapter-1-n1"></a></li>"#));
        assert!(html.contains("<br/>"));
        assert!(!html.contains("</br>"));
        assert!(!html.contains("</img>"));
    }

    #[test]
    fn extract_epub_html_chapters_reusing_ids_scopes_ids_and_links_per_chapter() {
        // Arrange

        let manifest = r#"<item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/>
            <item id="c2" href="text/two.xhtml" media-type="application/xhtml+xml"/>"#;
        let spine = r#"<itemref idref="c1"/><itemref idref="c2"/>"#;
        let opf_xml = opf(spine, manifest, "");
        let one = br##"<html><body><a href="#fn1">1</a><p id="fn1">One</p><a href="two.xhtml#fn1">next</a><a href="two.xhtml">two</a></body></html>"##;
        let two = br##"<html><body><a href='#fn1'>1</a><p id="fn1">Two</p><a href="https://example.com/#fn1">web</a></body></html>"##;

        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
            ("OEBPS/text/one.xhtml", one),
            ("OEBPS/text/two.xhtml", two),
        ]);

        // Act

        let html = extract_epub_html(bytes)
            .ok()
            .expect("expected extraction to succeed")
            .dto
            .html;

        // Assert

        assert_eq!(
            concat!(
                r##"<div id="chapter-1">"##,
                "\n",
                r##"<a href="#chapter-1-fn1">1</a><p id="chapter-1-fn1">One</p><a href="#chapter-2-fn1">next</a><a href="#chapter-2">two</a></div>"##,
                "\n",
                r##"<div id="chapter-2">"##,
                "\n",
                r##"<a href="#chapter-2-fn1">1</a><p id="chapter-2-fn1">Two</p><a href="https://example.com/#fn1">web</a></div>"##,
                "\n",
            ),
            html
        );
    }

    #[test]
    fn scope_chapter_links_svg_references_points_them_at_scoped_ids() {
        // Arrange

        let html = r##"<svg><defs><linearGradient id="g"></linearGradient></defs><use xlink:href="#glyph"></use><rect fill="url(#g)" style="clip-path: url('#c')"></rect></svg>"##;

        // Act

        let actual = scope_chapter_links(html, 2, "", &HashMap::new());

        // Assert

        assert_eq!(
            r##"<svg><defs><linearGradient id="chapter-2-g"></linearGradient></defs><use xlink:href="#chapter-2-glyph"></use><rect fill="url(#chapter-2-g)" style="clip-path: url('#chapter-2-c')"></rect></svg>"##,
            actual
        );
    }

    #[test]
    fn percent_decode_percent_before_multibyte_character_keeps_it() {
        // Arrange

        let input = "notes%aé%41.xhtml";

        // Act

        let actual = percent_decode(input);

        // Assert

        assert_eq!("notes%aéA.xhtml", actual);
    }

    #[test]
    fn extract_epub_html_invalid_zip_returns_error() {
        // Arrange

        let bytes = b"not a zip".to_vec();

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        assert!(result.is_err());
    }

    #[test]
    fn extract_epub_html_missing_container_xml_returns_error() {
        // Arrange

        let bytes = build_epub(&[("some-file.txt", b"hello")]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        assert!(result.is_err());
    }

    #[test]
    fn extract_epub_html_empty_spine_returns_no_content_error() {
        // Arrange

        let opf_xml = opf("", "", "");
        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
        ]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        assert!(result.is_err());
    }

    #[test]
    fn extract_epub_html_images_returns_asset_srcs_and_deduplicated_assets() {
        // Arrange

        let manifest = r#"
            <item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img1" href="images/cover.png" media-type="image/png"/>
        "#;
        let spine = r#"<itemref idref="chap1"/>"#;
        let opf_xml = opf(spine, manifest, "");
        let chapter = br#"<html><body><img src="images/cover.png"/><img src="./images/cover.png"/></body></html>"#;
        let png_bytes: &[u8] = &[0x89, b'P', b'N', b'G', 0, 0, 0, 0];

        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
            ("OEBPS/chapter1.xhtml", chapter),
            ("OEBPS/images/cover.png", png_bytes),
        ]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        let extraction = result.ok().expect("expected extraction to succeed");
        let id = AssetId::from_bytes(png_bytes);
        assert_eq!(extraction.dto.html.matches(&id.src()).count(), 2);
        assert!(!extraction.dto.html.contains("images/cover.png"));
        assert_eq!(extraction.images.len(), 1);
        assert_eq!(extraction.images[0].id, id);
        assert_eq!(extraction.images[0].mime_type, "image/png");
    }

    #[test]
    fn extract_epub_html_svg_image_inlines_data_uri_without_asset() {
        // Arrange

        let manifest = r#"
            <item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img1" href="images/logo.svg" media-type="image/svg+xml"/>
        "#;
        let spine = r#"<itemref idref="chap1"/>"#;
        let opf_xml = opf(spine, manifest, "");
        let chapter = br#"<html><body><img src="images/logo.svg"/></body></html>"#;
        let svg_bytes: &[u8] = br#"<svg xmlns="http://www.w3.org/2000/svg"/>"#;

        let bytes = build_epub(&[
            ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
            ("OEBPS/content.opf", opf_xml.as_bytes()),
            ("OEBPS/chapter1.xhtml", chapter),
            ("OEBPS/images/logo.svg", svg_bytes),
        ]);

        // Act

        let result = extract_epub_html(bytes);

        // Assert

        let extraction = result.ok().expect("expected extraction to succeed");
        assert!(extraction.dto.html.contains("data:image/svg+xml;base64,"));
        assert!(!extraction.dto.html.contains("images/logo.svg"));
        assert!(extraction.images.is_empty());
    }
}
