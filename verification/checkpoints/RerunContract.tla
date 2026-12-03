---------------------------- MODULE RerunContract ----------------------------
EXTENDS RerunPolicy, Json
CONSTANTS MaxReruns, OutputFile
VARIABLES state, before, input, decision
vars == <<state, before, input, decision>>

Init == /\ state = Initial /\ before = Initial
        /\ input = ResetInput /\ decision = "reset"
Next == \E nextInput \in Inputs :
          LET result == Step(MaxReruns, state, nextInput)
          IN /\ before' = state /\ input' = nextInput
             /\ state' = result.after /\ decision' = result.decision
Spec == Init /\ [][Next]_vars

TypeOK == /\ state \in States(MaxReruns) /\ before \in States(MaxReruns)
          /\ input \in Inputs
          /\ decision \in {"reset", "running", "converged", "limit", "no-progress"}
NoFalseNoProgress == decision # "no-progress" \/
                     (input.source # Unknown /\ input.source = before.last /\ ~input.changed)
ResetStartsFresh == decision \notin {"reset", "converged"} \/ state = Initial
BudgetRespected == /\ (decision = "running" => state.count = before.count + 1)
                   /\ (decision = "limit" => before.count = MaxReruns)
StoppedStateKept == decision \notin {"limit", "no-progress"} \/ state = before

\* The same operators drive model checking and the implementation oracle.
\* Export all typed transitions; the consumer retains only reachable states.
Export == JsonSerialize(OutputFile,
    [limit |-> MaxReruns, initial |-> Initial, inputs |-> Inputs,
     rows |-> {[before |-> old, input |-> event,
                result |-> Step(MaxReruns, old, event)] :
                  old \in States(MaxReruns), event \in Inputs}])
=============================================================================
