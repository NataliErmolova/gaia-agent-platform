## Task: choose one offer

Choose the offer from `shortlist` that best fits the mandate. The shortlist has already been filtered by code,
so every offer on it is allowed. Prefer the lowest total; break ties by earlier delivery, then rating.

Give only reasons that are true in the shortlist data.

Reply with JSON:
{"offer_id": "<offer_id from the shortlist>", "reasons": [{"kind": "cheapest_total"}, {"kind": "has_feature", "feature": "<feature>"}], "note": "<one short sentence, optional>"}
