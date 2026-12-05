# Writing a blog post

1. Copy `content/posts/_template.md` to a new file in the same folder. The file name becomes the address: `moving-out-in-winter.md` becomes `/blog/moving-out-in-winter/`. Use lowercase letters, numbers and hyphens.
2. Fill in `title`, `description` and `date`, then write below the second `---`.
3. Set `draft: false` when it is ready. Drafts are never published.
4. Save it to `main` on GitHub (**Add file → Create new file** inside `content/posts`). The site publishes itself if the tests pass.

The Blog menu link, the blog page and the sitemap entry appear with the first published post.

## Formatting

| Type this | To get |
| --- | --- |
| `## Heading` or `### Smaller heading` | Headings |
| `**bold**`, `*italic*` | Bold, italic |
| `- item` or `1. item` | Lists |
| `[words](https://example.com)` or `[words](/guides/)` | Links |
| `> text` | Highlighted note |

Images, tables and HTML are not supported.

Optional settings: `updated: 2026-12-20` after a real revision, and `author: Name`.

## Preview drafts on your computer

```powershell
$env:BLOG_DRAFTS='1'; npm run build; Remove-Item Env:BLOG_DRAFTS
```

```powershell
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

## If a post does not appear

Open the repository's **Actions** tab. A failed run shows the reason: a problem in a post names that file, and a link to a page that does not exist shows the missing path. The live site stays as it was.

## Before publishing

Link a dated source for any claim about a company's rules or prices. Label example prices as examples. The repository is public, so drafts saved to GitHub can be read there.
