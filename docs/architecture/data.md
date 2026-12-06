# Data model

Brume stores each project as one document ([ADR-007](../adr/007-project-document.md)). PostgreSQL keeps it whole in a JSONB column ([ADR-003](../adr/003-postgresql-jsonb.md)), so a change to the document format needs no change to the table. A breaking change raises the document `version`, and the saved documents must then be migrated.

## Database of `apps/api`

```mermaid
erDiagram
  Project {
    uuid id PK "UUID v7, set by Prisma"
    text name "copy of document.name"
    jsonb document "the project document"
    timestamp createdAt
    timestamp updatedAt
  }
```

The schema is `apps/api/prisma/schema.prisma` and its migrations are in `apps/api/prisma/migrations` ([ADR-009](../adr/009-prisma-orm.md)). The API checks every document with `projectSchema` before it saves it.

## The project document

`projectSchema` in `packages/shared` defines it. The API saves it as is and the generator turns it into a backend. The canvas will build its blocks from it (#48): today it keeps its own React Flow state.

```mermaid
erDiagram
  Project ||--o{ Model : models
  Project ||--o{ Relation : relations
  Project ||--o{ Position : layout
  Model ||--o{ Field : fields
  Relation }o--|| Model : "from"
  Relation }o--|| Model : "to"
  Model |o--o| Position : "block of"

  Project {
    number version "1"
    string name
  }
  Model {
    string id
    string name "identifier"
  }
  Field {
    string id
    string name "identifier"
    string type "string, number, boolean, date, json or enum"
    boolean required
    boolean unique
    any defaultValue "optional, of the field type"
    string[] enumValues "enum fields only"
  }
  Relation {
    string id
    string from "model id"
    string to "model id"
    string kind "one-to-one, one-to-many or many-to-many"
  }
  Position {
    number x
    number y
  }
```

- **`layout`** maps a model id to the position of its block. Only the canvas will read it: the generator ignores it, and nothing checks that each key is the id of a model, so a position can have no model.
- **`version`** is raised on every breaking change, so saved projects can be migrated. `projectSchema` accepts only version `1` today.
- **Names** of models, fields and enum values are identifiers: a letter, then letters, digits and underscores, up to 63 characters, so the generator uses them as is.
- **Limits**, in `projectLimits`: 200 models, 200 fields per model, 500 relations, 100 enum values.
- **Checks across items** (duplicate names, a relation to an unknown model) are not in `projectSchema`: the generator's `validate` does them.

The generator adds what the user does not draw: the primary key `id` of each model, the foreign keys and the relation fields. Its [README](../../packages/generator/README.md#the-internal-model) gives the naming rules.
