# SPA v1.0.0 local release review

Read [release notes and known Day print defect](Release_Notes.md) and the [pre-deployment checklist](Pre_Deployment.md) first.

This is a local review candidate for one school and one Campus Director. It is not an authorization to install, distribute or change school infrastructure.

- [Installation and configuration](Installation.md)
- [Director and visitor guide](User_Guide.md)
- [Operation, backup and rollback](Operations.md)
- [Software requirements](SRS.md)
- [Entity relationship diagram](ERD.md)
- [UI and interaction design](UI_UX.md)
- [Approved PDF designs](PDF_Output.md)
- [Acceptance evidence and open decisions](Acceptance.md)

The backend includes migrations and both print renderers. The frontend is already built. Only the frontend directory belongs in the public web root. Keep the backend, configuration, manifest and print resources private. The docs/references directory holds only application templates and three required institutional images.

MANIFEST.sha256 lists each payload file relative to the package root. Compare the outer ZIP digest with the owner's separately held checksum before extracting. Verify the manifest after extraction. Neither digest establishes the identity of the sender.

The package contains no login, production settings, database contents, Subjectcodes workbook, official sample PDFs, private analysis, installed frontend dependencies or dependency cache. Keep frontend-source private.
