-- Seed structured schema.fields on built-in knowledge types (ADR-016 clarification).
-- Users still cannot edit built-in type schemas; entry custom_fields values remain editable.

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"aliases","label":"Aliases","type":"text"},{"key":"age","label":"Age","type":"text"},{"key":"occupation","label":"Occupation","type":"text"},{"key":"affiliation","label":"Affiliation","type":"text"},{"key":"appearance","label":"Appearance","type":"textarea"},{"key":"personality","label":"Personality","type":"textarea"}]}'
WHERE id = '11111111-1111-4111-8111-111111111101' AND is_builtin = 1;

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"region","label":"Region","type":"text"},{"key":"climate","label":"Climate","type":"text"},{"key":"scale","label":"Scale","type":"text"},{"key":"landmarks","label":"Landmarks","type":"textarea"},{"key":"atmosphere","label":"Atmosphere","type":"textarea"}]}'
WHERE id = '11111111-1111-4111-8111-111111111102' AND is_builtin = 1;

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"when","label":"When","type":"text"},{"key":"where","label":"Where","type":"text"},{"key":"participants","label":"Participants","type":"textarea"},{"key":"outcome","label":"Outcome","type":"textarea"},{"key":"ongoing","label":"Ongoing","type":"boolean"}]}'
WHERE id = '11111111-1111-4111-8111-111111111103' AND is_builtin = 1;

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"owner","label":"Owner","type":"text"},{"key":"origin","label":"Origin","type":"text"},{"key":"material","label":"Material","type":"text"},{"key":"powers","label":"Powers","type":"textarea"},{"key":"status","label":"Status","type":"text"}]}'
WHERE id = '11111111-1111-4111-8111-111111111104' AND is_builtin = 1;

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"leader","label":"Leader","type":"text"},{"key":"headquarters","label":"Headquarters","type":"text"},{"key":"purpose","label":"Purpose","type":"textarea"},{"key":"members_note","label":"Members","type":"textarea"},{"key":"status","label":"Status","type":"text"}]}'
WHERE id = '11111111-1111-4111-8111-111111111105' AND is_builtin = 1;

UPDATE knowledge_types
SET schema = '{"fields":[{"key":"domain","label":"Domain","type":"text"},{"key":"severity","label":"Severity","type":"text"},{"key":"exceptions","label":"Exceptions","type":"textarea"},{"key":"consequences","label":"Consequences","type":"textarea"},{"key":"publicly_known","label":"Publicly known","type":"boolean"}]}'
WHERE id = '11111111-1111-4111-8111-111111111106' AND is_builtin = 1;
