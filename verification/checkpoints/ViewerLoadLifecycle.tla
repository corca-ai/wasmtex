------------------------ MODULE ViewerLoadLifecycle ------------------------
EXTENDS Integers, FiniteSets, TLC
CONSTANTS CleanupFailure, CheckAdoption
Documents == 1..2
Pending == {"loading", "page", "ready"}
VARIABLES latest, epoch, token, stage, live, shown, destroyed, staleAdoption
vars == <<latest, epoch, token, stage, live, shown, destroyed, staleAdoption>>

Init == /\ latest = 0 /\ epoch = 0 /\ shown = 0 /\ live = {}
        /\ destroyed = FALSE /\ staleAdoption = FALSE
        /\ token = [d \in Documents |-> 0]
        /\ stage = [d \in Documents |-> "absent"]

Request ==
    /\ ~destroyed /\ latest < 2
    /\ latest' = latest + 1 /\ epoch' = epoch + 1
    /\ token' = [token EXCEPT ![latest'] = epoch']
    /\ stage' = [stage EXCEPT ![latest'] = "loading"]
    /\ live' = live \cup {latest'}
    /\ UNCHANGED <<shown, destroyed, staleAdoption>>

Loaded(d) ==
    /\ stage[d] = "loading"
    /\ LET current == token[d] = epoch
       IN /\ stage' = [stage EXCEPT ![d] = IF current THEN "page" ELSE "done"]
          /\ live' = IF current THEN live ELSE live \ {d}
    /\ UNCHANGED <<latest, epoch, token, shown, destroyed, staleAdoption>>

\* getPage finishes inside the helper; adoption is a separate caller continuation.
PageReady(d) ==
    /\ stage[d] = "page"
    /\ stage' = [stage EXCEPT ![d] = "ready"]
    /\ UNCHANGED <<latest, epoch, token, live, shown, destroyed, staleAdoption>>

Adopt(d) ==
    /\ stage[d] = "ready"
    /\ LET current == token[d] = epoch
           accepted == current \/ ~CheckAdoption
       IN /\ stage' = [stage EXCEPT ![d] = "done"]
          /\ live' = IF accepted THEN (live \ {shown}) ELSE live \ {d}
          /\ shown' = IF accepted THEN d ELSE shown
          /\ staleAdoption' = (staleAdoption \/ (accepted /\ ~current))
    /\ UNCHANGED <<latest, epoch, token, destroyed>>

\* Both parsing the PDF and reading its first page can reject before adoption.
Fail(d) ==
    /\ stage[d] \in {"loading", "page"}
    /\ stage' = [stage EXCEPT ![d] = "failed"]
    /\ live' = IF CleanupFailure THEN live \ {d} ELSE live
    /\ UNCHANGED <<latest, epoch, token, shown, destroyed, staleAdoption>>

Destroy ==
    /\ ~destroyed /\ destroyed' = TRUE /\ epoch' = epoch + 1
    /\ live' = live \ {shown} /\ shown' = 0
    /\ UNCHANGED <<latest, token, stage, staleAdoption>>

Progress(d) == Loaded(d) \/ PageReady(d) \/ Adopt(d) \/ Fail(d)
Idle == /\ \A d \in Documents : stage[d] \notin Pending
        /\ UNCHANGED vars
Next == Request \/ Destroy \/ (\E d \in Documents : Progress(d)) \/ Idle
Spec == Init /\ [][Next]_vars /\ (\A d \in Documents : WF_vars(Progress(d)))

TypeOK == /\ latest \in 0..2 /\ epoch \in 0..3 /\ shown \in 0..2
          /\ token \in [Documents -> 0..3]
          /\ stage \in [Documents -> Pending \cup {"absent", "done", "failed"}]
          /\ live \subseteq Documents /\ destroyed \in BOOLEAN /\ staleAdoption \in BOOLEAN
FailedLoadsReleased == \A d \in Documents : stage[d] = "failed" => d \notin live
NoOrphanedTasks == live \subseteq {d \in Documents : stage[d] \in Pending} \cup {shown}
NoStaleAdoption == ~staleAdoption
ShownTaskLive == shown # 0 => shown \in live
DestroyedStaysEmpty == destroyed => shown = 0
Settles == \A d \in Documents : stage[d] \in Pending ~> stage[d] \notin Pending
DestroyReleasesAll == destroyed ~> live = {}
=============================================================================
