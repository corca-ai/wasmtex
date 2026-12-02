-------------------------- MODULE RerunConvergence --------------------------
EXTENDS Naturals, TLC
CONSTANTS Exact, MaxReruns
Sources == {"Aa", "BB", "CC"}
VARIABLES count, last, current, status
vars == <<count, last, current, status>>
\* Aa and BB collide under the previous signatureOf implementation.
Same(a, b) == IF Exact THEN a = b
             ELSE a = b \/ (a \in {"Aa", "BB"} /\ b \in {"Aa", "BB"})
Init == /\ count = 0 /\ last = "none" /\ current = "none"
        /\ status = "running"
\* One decide() call. The environment supplies an arbitrary next state, log
\* rerun request, and auxiliaryChanged flag; this does not model TeX semantics.
Decide(source, requested, changed) ==
    /\ status = "running"
    /\ current' = source
    /\ IF ~requested /\ ~changed
          THEN /\ status' = "converged" /\ count' = 0 /\ last' = "none"
          ELSE IF count >= MaxReruns
            THEN /\ status' = "limit" /\ UNCHANGED <<count, last>>
            ELSE IF ~changed /\ last # "none" /\ Same(source, last)
              THEN /\ status' = "no-progress" /\ UNCHANGED <<count, last>>
              ELSE /\ status' = "running" /\ count' = count + 1 /\ last' = source
Next == \E source \in Sources, requested \in BOOLEAN, changed \in BOOLEAN :
          Decide(source, requested, changed)
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK == /\ count \in 0..MaxReruns /\ last \in Sources \cup {"none"}
          /\ current \in Sources \cup {"none"}
          /\ status \in {"running", "converged", "limit", "no-progress"}
NoFalseNoProgress == status # "no-progress" \/ current = last
Terminates == <>(status # "running")
=============================================================================
