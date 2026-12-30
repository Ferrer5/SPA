# Entity relationship diagram

The diagram shows the scheduling domain and the Director account referenced by authorization history. Other framework tables are omitted. Each line runs from a referenced record to its dependents.

```mermaid
erDiagram
    SchoolYear ||--o{ Semester : contains
    Semester ||--o{ Curriculum : groups
    Program o|--o{ Curriculum : groups
    ClassType ||--o{ Curriculum : bounds
    Teacher ||--o{ Curriculum : advises
    Curriculum ||--o{ CurriculumSubject : includes
    Subject ||--o{ CurriculumSubject : supplies
    Teacher o|--o{ CurriculumSubject : lecture_instructor
    Teacher o|--o{ CurriculumSubject : laboratory_instructor
    CurriculumSubject ||--o{ Meeting : schedules
    Teacher ||--o{ Meeting : teaches
    Room ||--o{ Meeting : hosts
    Official ||--o{ SignatureAsset : owns
    Official ||--o{ SignatoryAssignment : fills
    SignatureAsset o|--o{ SignatoryAssignment : supplies
    Curriculum ||--o{ SignatorySnapshot : preserves
    SignatureAsset o|--o{ SignatorySnapshot : appears_on
    Maker o|--o{ Curriculum : prepared_by
    Checker o|--o{ Curriculum : certified_by
    Approver o|--o{ Curriculum : approved_by
    Teacher ||--o{ SharedTeachingSession : leads
    Room o|--o{ SharedTeachingSession : combined_room
    Room o|--o{ SharedTeachingSessionParticipant : rotating_room
    SharedTeachingSession o|--o{ Meeting : groups
    User ||--o{ SharedSessionAuthorization : authorizes
    SharedTeachingSession ||--o{ SharedTeachingSessionParticipant : links
    Curriculum ||--o{ SharedTeachingSessionParticipant : participates
    CurriculumSubject ||--o{ SharedTeachingSessionParticipant : accounts_for
```

## Keys and invariants

Each participant has one meeting for its section and subject. Combined classes share one room. Rotations require distinct assigned rooms. Authorization events store the original session identifier, Director, timestamp, action and assignment snapshots. They survive group removal. The diagram includes the Director account for this relationship.

| Entity | Important fields and constraints |
| --- | --- |
| Program | Each program has a unique code and a title. A linked curriculum or recycled draft prevents removal. |
| SchoolYear, Semester | Unique year name and unique term within a year. |
| ClassType, Teacher, Room | Time bounds, named instructor and room. Teacher and room records support deactivation. |
| Curriculum | Semester, optional program, class type, adviser, name, student count and publication state. Unique semester and name. Optional major and assignment values belong to the individual section and appear on its official printout. |
| CurriculumSubject | One subject per curriculum. Copy code, title, LEC and LAB units and hours. Instructor links may differ by component. |
| Meeting | Curriculum subject, actual teacher, room, component, day, start and end. End follows start. |
| SharedTeachingSession, SharedTeachingSessionParticipant | One authorized physical session links distinct curriculum subjects. Each participant retains its own component accounting. |
| SchoolSettings, Signatory | Singleton branding settings and independent legacy signatory records. Neither supplies missing historical assignments. |

## Signatory history

Maker, Checker and Approver each store an ID, full name, position, normalized name and position, nullable status and creation and update timestamps. The normalized pair is unique per role. Status is NULL or latest, with at most one latest row per role.

Each new Curriculum requires all three protected references and six copied fields. The pairs are maker_full_name and maker_position, checker_full_name and checker_position, approver_full_name and approver_position. Nullable links and blank snapshot columns remain available for historical records only. Printing reads the copies.

Migration 0012 retains those histories and imports their latest officials into the three fixed roles. Official identities use the exact name and title. SignatureAsset holds private, re-encoded PNG bytes. SignatoryAssignment stores the active official, optional image and placement per role. SignatorySnapshot records the copied names, positions, image versions, placement and authorization for a publication. Old publications start unsigned. DirectorActivity logs authorized image use without image bytes.
