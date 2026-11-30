-- A big project's whole document is kept in the project-media bucket at <id>/doc/<time>.json (api/projects.js stow),
-- but the bucket was made allowing only pictures and PDFs, so every save of a project over about 450 KB was refused
-- (415 invalid_mime_type) from Nov 16 to Nov 30 and, with it, the rest of that device's sync. Applied to the live
-- database on Nov 30; kept here so a fresh setup has it. Additive: one more allowed type.
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'application/json')
where id = 'project-media' and not ('application/json' = any(allowed_mime_types));
