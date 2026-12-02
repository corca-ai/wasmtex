-------------------------- MODULE SiblingOwnership --------------------------
EXTENDS Integers, TLC
CONSTANTS RetireSiblings, GuardExportEpoch
None == -1
Epochs == 0..2
VARIABLES revision, inputEpoch, workspaceEpoch, figureOwner, figureCacheOwner, exportOwner,
          pending, started, setupValid, acceptedValid
vars == <<revision, inputEpoch, workspaceEpoch, figureOwner, figureCacheOwner, exportOwner,
          pending, started, setupValid, acceptedValid>>
Init == /\ revision = 0 /\ inputEpoch = 0 /\ workspaceEpoch = 0
        /\ figureOwner = None /\ figureCacheOwner = None /\ exportOwner = None
        /\ pending = "none" /\ started = 0
        /\ setupValid = TRUE /\ acceptedValid = TRUE

\* Entry/project transitions replace the input scope. A working-directory flush
\* replaces only the workspace: its old figure cache cannot describe installed PDFs.
Reset(changeInput) ==
    /\ revision < 2 /\ revision' = revision + 1
    /\ workspaceEpoch' = revision'
    /\ inputEpoch' = IF changeInput THEN revision' ELSE inputEpoch
    /\ figureOwner' = IF RetireSiblings THEN None ELSE figureOwner
    /\ figureCacheOwner' = IF RetireSiblings THEN None ELSE figureCacheOwner
    /\ exportOwner' = IF RetireSiblings THEN None ELSE exportOwner
    /\ UNCHANGED <<pending, started, setupValid, acceptedValid>>

\* An ordinary input edit invalidates an export while keeping reusable siblings.
Edit == /\ revision < 2 /\ revision' = revision + 1 /\ inputEpoch' = revision'
        /\ UNCHANGED <<workspaceEpoch, figureOwner, figureCacheOwner, exportOwner,
                        pending, started, setupValid, acceptedValid>>

RenderFigure ==
    /\ figureOwner' = IF figureOwner = None THEN workspaceEpoch ELSE figureOwner
    /\ figureCacheOwner' = figureOwner'
    /\ UNCHANGED <<revision, inputEpoch, workspaceEpoch, exportOwner, pending, started,
                    setupValid, acceptedValid>>

StartExport ==
    /\ pending = "none" /\ pending' = "setup" /\ started' = inputEpoch
    /\ UNCHANGED <<revision, inputEpoch, workspaceEpoch, figureOwner, figureCacheOwner,
                    exportOwner, setupValid, acceptedValid>>
MayContinue == ~GuardExportEpoch \/ started = inputEpoch
SetupExport ==
    /\ pending = "setup"
    /\ pending' = IF MayContinue THEN "result" ELSE "none"
    /\ setupValid' = (~MayContinue \/ started = inputEpoch)
    /\ exportOwner' = IF MayContinue /\ exportOwner = None
                       THEN workspaceEpoch ELSE exportOwner
    /\ UNCHANGED <<revision, inputEpoch, workspaceEpoch, figureOwner, figureCacheOwner,
                    started, acceptedValid>>
\* Completion may arrive after a sibling was retired, including asynchronous
\* inspection of already-returned PDF bytes. It must not publish stale input.
FinishExport ==
    /\ pending = "result" /\ pending' = "none"
    /\ acceptedValid' = (~MayContinue \/ started = inputEpoch)
    /\ UNCHANGED <<revision, inputEpoch, workspaceEpoch, figureOwner, figureCacheOwner,
                    exportOwner, started, setupValid>>
Next == Reset(TRUE) \/ Reset(FALSE) \/ Edit \/ RenderFigure \/ StartExport \/ SetupExport \/ FinishExport
Spec == Init /\ [][Next]_vars /\ WF_vars(SetupExport) /\ WF_vars(FinishExport)
TypeOK == /\ revision \in Epochs /\ inputEpoch \in Epochs /\ workspaceEpoch \in Epochs
          /\ inputEpoch <= revision /\ workspaceEpoch <= revision
          /\ figureOwner \in Epochs \cup {None}
          /\ figureCacheOwner \in Epochs \cup {None}
          /\ exportOwner \in Epochs \cup {None}
          /\ pending \in {"none", "setup", "result"} /\ started \in Epochs
          /\ setupValid \in BOOLEAN /\ acceptedValid \in BOOLEAN
SiblingsOwned == /\ figureOwner \in {None, workspaceEpoch}
                 /\ figureCacheOwner \in {None, workspaceEpoch}
                 /\ exportOwner \in {None, workspaceEpoch}
NoStaleSetup == setupValid
NoStaleExport == acceptedValid
Settles == (pending # "none") ~> (pending = "none")
=============================================================================
