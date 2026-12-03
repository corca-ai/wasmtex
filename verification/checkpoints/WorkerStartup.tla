--------------------------- MODULE WorkerStartup ---------------------------
EXTENDS Integers, FiniteSets, TLC
CONSTANTS CaptureSignal, CancelOnFailure, CheckCompletion
Sessions == 1..2
VARIABLES started, current, ready, failed, cancelled, asset, owner, result, staleSuccess
vars == <<started, current, ready, failed, cancelled, asset, owner, result, staleSuccess>>

Init == /\ started = 0 /\ current = 0
        /\ ready = {} /\ failed = {} /\ cancelled = {}
        /\ asset = [s \in Sessions |-> "absent"]
        /\ owner = [s \in Sessions |-> 0]
        /\ result = [s \in Sessions |-> "absent"]
        /\ staleSuccess = FALSE

Start == /\ current = 0 /\ started < 2
         /\ started' = started + 1 /\ current' = started'
         /\ asset' = [asset EXCEPT ![current'] = "waiting"]
         /\ result' = [result EXCEPT ![current'] = "pending"]
         /\ UNCHANGED <<ready, failed, cancelled, owner, staleSuccess>>

WorkerReady(s) ==
    /\ current = s /\ s \notin ready /\ s \notin failed
    /\ ready' = ready \cup {s}
    /\ UNCHANGED <<started, current, failed, cancelled, asset, owner, result, staleSuccess>>

\* Asset preparation can resume after terminate/reinitialize changed current.
BeginAssets(s) ==
    /\ asset[s] = "waiting"
    /\ LET signalOwner == IF CaptureSignal THEN s ELSE current
       IN /\ owner' = [owner EXCEPT ![s] = signalOwner]
          /\ asset' = [asset EXCEPT ![s] =
               IF signalOwner = 0 \/ signalOwner \in cancelled THEN "done" ELSE "fetching"]
    /\ UNCHANGED <<started, current, ready, failed, cancelled, result, staleSuccess>>

CompleteAssets(s) ==
    /\ asset[s] = "fetching"
    /\ asset' = [asset EXCEPT ![s] = "done"]
    /\ UNCHANGED <<started, current, ready, failed, cancelled, owner, result, staleSuccess>>

CancelAssets(s) == [q \in Sessions |->
    IF asset[q] = "fetching" /\ owner[q] = s THEN "done" ELSE asset[q]]

Terminate ==
    /\ current # 0
    /\ cancelled' = cancelled \cup {current}
    /\ asset' = CancelAssets(current)
    /\ current' = 0
    /\ UNCHANGED <<started, ready, failed, owner, result, staleSuccess>>

\* A primary or converter failure can arrive after its ready promise resolved.
Fail ==
    /\ current # 0
    /\ failed' = failed \cup {current}
    /\ cancelled' = IF CancelOnFailure THEN cancelled \cup {current} ELSE cancelled
    /\ asset' = IF CancelOnFailure THEN CancelAssets(current) ELSE asset
    /\ current' = 0
    /\ UNCHANGED <<started, ready, owner, result, staleSuccess>>

Finish(s) ==
    /\ result[s] = "pending" /\ asset[s] = "done"
    /\ s \in ready \cup failed \cup cancelled
    /\ LET valid == current = s /\ s \notin cancelled \cup failed
           success == s \in ready /\ (valid \/ ~CheckCompletion)
       IN /\ result' = [result EXCEPT ![s] = IF success THEN "ok" ELSE "error"]
          /\ staleSuccess' = (staleSuccess \/ (success /\ ~valid))
    /\ UNCHANGED <<started, current, ready, failed, cancelled, asset, owner>>

Progress(s) == WorkerReady(s) \/ BeginAssets(s) \/ CompleteAssets(s) \/ Finish(s)
Next == Start \/ Terminate \/ Fail \/ (\E s \in Sessions : Progress(s))
Spec == Init /\ [][Next]_vars /\ (\A s \in Sessions : WF_vars(Progress(s)))

TypeOK == /\ started \in 0..2 /\ current \in 0..2
          /\ ready \subseteq Sessions /\ failed \subseteq Sessions /\ cancelled \subseteq Sessions
          /\ owner \in [Sessions -> 0..2]
          /\ asset \in [Sessions -> {"absent", "waiting", "fetching", "done"}]
          /\ result \in [Sessions -> {"absent", "pending", "ok", "error"}]
          /\ staleSuccess \in BOOLEAN
NoRetiredIO == \A s \in cancelled : asset[s] # "fetching"
NoFailedIO == \A s \in failed : asset[s] # "fetching"
NoStaleSuccess == ~staleSuccess
Settles == \A s \in Sessions : result[s] = "pending" ~> result[s] # "pending"
=============================================================================
