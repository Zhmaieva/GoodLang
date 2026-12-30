-- Initial paid subscription checkouts in the last 30 days.
-- 700 is the overall total. Sentence rows are subsets; do not sum them with 700.
WITH purchase_actions(action_type, sentence_id) AS (VALUES
    (700, 'ALL'),
    (710, 'toilet-paper'), (711, 'phone-battery'), (712, 'kettle'),
    (713, 'plant-windowsill'), (714, 'take-off-hat'), (715, 'queue'),
    (716, 'on-my-way'), (717, 'thanks-reminder'), (718, 'not-on-purpose'),
    (719, 'zip-jacket'), (720, 'lost-voice'), (721, 'sour-milk'),
    (722, 'move-over'), (723, 'overslept'), (724, 'water-boiled'),
    (725, 'mixed-up-days'), (726, 'door-ajar')
)
SELECT p.action_type, p.sentence_id, COUNT(al.action_type) AS purchases
FROM purchase_actions p
LEFT JOIN account_log al ON al.action_type = p.action_type
    AND al.created_at >= NOW() - INTERVAL '30 days'
    AND (al.source_event_id LIKE 'stripe_checkout:%' OR al.source_event_id LIKE 'apple_transaction:%')
GROUP BY p.action_type, p.sentence_id
ORDER BY p.action_type;
