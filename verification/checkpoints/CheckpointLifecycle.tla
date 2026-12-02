------------------------- MODULE CheckpointLifecycle -------------------------
EXTENDS Naturals, FiniteSets, TLC
CONSTANTS Exact, GuardGeneration
\* Two distinct sources deliberately have the same legacy fingerprint.
Sources == {"Aa", "BB"}
Ids == {1, 2}
VARIABLES source, generation, held, evidence, pending, started, captured,
          accepted, validAcceptance
vars == <<source, generation, held, evidence, pending, started, captured,
          accepted, validAcceptance>>
Same(a, b) == IF Exact THEN a = b ELSE TRUE
Init == /\ source = "Aa" /\ generation = 0 /\ held = {}
        /\ evidence = [id \in Ids |-> "Aa"] /\ pending = FALSE
        /\ started = 0 /\ captured = "Aa" /\ accepted = FALSE
        /\ validAcceptance = TRUE
Capture(id) == /\ ~pending /\ held' = held \cup {id}
               /\ evidence' = [evidence EXCEPT ![id] = source]
               /\ UNCHANGED <<source, generation, pending, started, captured,
                               accepted, validAcceptance>>
Edit(next) == /\ generation < 2 /\ next # source
              /\ source' = next /\ generation' = generation + 1
              /\ held' = {id \in held : Same(evidence[id], next)}
              /\ UNCHANGED <<evidence, pending, started, captured, accepted, validAcceptance>>
Reset == /\ generation < 2 /\ generation' = generation + 1 /\ held' = {}
         /\ UNCHANGED <<source, evidence, pending, started, captured, accepted, validAcceptance>>
Evict(id) == /\ id \in held /\ held' = held \ {id}
             /\ UNCHANGED <<source, generation, evidence, pending, started,
                             captured, accepted, validAcceptance>>
Start(id) == /\ ~pending /\ id \in held /\ Same(evidence[id], source)
             /\ pending' = TRUE /\ started' = generation /\ captured' = evidence[id]
             /\ UNCHANGED <<source, generation, held, evidence, accepted, validAcceptance>>
Finish == /\ pending /\ pending' = FALSE
          /\ accepted' = (~GuardGeneration \/ started = generation)
          /\ validAcceptance' = (~accepted' \/ (started = generation /\ captured = source))
          /\ held' = IF accepted' THEN held \cup {1} ELSE held
          /\ evidence' = IF accepted' THEN [evidence EXCEPT ![1] = captured] ELSE evidence
          /\ UNCHANGED <<source, generation, started, captured>>
Next == (\E id \in Ids : Capture(id) \/ Start(id) \/ Evict(id))
        \/ (\E next \in Sources : Edit(next)) \/ Reset \/ Finish
Spec == Init /\ [][Next]_vars /\ WF_vars(Finish)
NoStaleCompletion == validAcceptance
HeldProofsMatch == \A id \in held : evidence[id] = source
Settles == pending ~> ~pending
=============================================================================
