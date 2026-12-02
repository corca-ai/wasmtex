-------------------------- MODULE ViewerOwnership --------------------------
EXTENDS Integers, TLC
CONSTANTS SeparateLoadGate, TerminalDestroy
Documents == 1..2
VARIABLES latest, shown, loadEpoch, paints, zooms, destroyed, stage, token
vars == <<latest, shown, loadEpoch, paints, zooms, destroyed, stage, token>>
Init == /\ latest = 0 /\ shown = 0 /\ loadEpoch = 0 /\ paints = 0 /\ zooms = 0
        /\ destroyed = FALSE
        /\ stage = [d \in Documents |-> "absent"]
        /\ token = [d \in Documents |-> 0]

Request ==
    /\ (~destroyed \/ ~TerminalDestroy) /\ latest < 2
    /\ latest' = latest + 1 /\ loadEpoch' = loadEpoch + 1
    /\ stage' = [stage EXCEPT ![latest'] = "loading"]
    /\ token' = [token EXCEPT ![latest'] = loadEpoch']
    /\ UNCHANGED <<shown, paints, zooms, destroyed>>

\* All scale controls request a repaint of the currently displayed document.
\* The legacy common gate also invalidates an unrelated pending PDF load.
Zoom == /\ ~destroyed /\ zooms < 2 /\ zooms' = zooms + 1
        /\ paints' = paints + 1
        /\ loadEpoch' = IF SeparateLoadGate THEN loadEpoch ELSE loadEpoch + 1
        /\ UNCHANGED <<latest, shown, destroyed, stage, token>>

\* The two completions correspond to getDocument and its first getPage.
Complete(d) ==
    /\ stage[d] \in {"loading", "page"}
    /\ LET live == token[d] = loadEpoch
           adopt == live /\ stage[d] = "page"
       IN /\ stage' = [stage EXCEPT ![d] =
                        IF live /\ stage[d] = "loading" THEN "page" ELSE "done"]
          /\ shown' = IF adopt THEN d ELSE shown
          /\ paints' = IF adopt THEN paints + 1 ELSE paints
    /\ UNCHANGED <<latest, loadEpoch, zooms, destroyed, token>>

Destroy == /\ ~destroyed /\ destroyed' = TRUE
           /\ loadEpoch' = loadEpoch + 1 /\ paints' = paints + 1 /\ shown' = 0
           /\ UNCHANGED <<latest, zooms, stage, token>>
Idle == /\ \A d \in Documents : stage[d] \in {"absent", "done"}
        /\ UNCHANGED vars
Next == Request \/ Zoom \/ Destroy \/ (\E d \in Documents : Complete(d)) \/ Idle
Spec == Init /\ [][Next]_vars /\ (\A d \in Documents : WF_vars(Complete(d)))
TypeOK == /\ latest \in 0..2 /\ shown \in 0..2 /\ loadEpoch \in 0..5
          /\ paints \in 0..5 /\ zooms \in 0..2 /\ destroyed \in BOOLEAN
          /\ stage \in [Documents -> {"absent", "loading", "page", "done"}]
          /\ token \in [Documents -> 0..5]
LatestDocumentKept == (~destroyed /\ latest # 0 /\ stage[latest] = "done")
                       => shown = latest
DestroyedStaysEmpty == destroyed => shown = 0
Settles == \A d \in Documents :
             (stage[d] \in {"loading", "page"}) ~> (stage[d] = "done")
=============================================================================
