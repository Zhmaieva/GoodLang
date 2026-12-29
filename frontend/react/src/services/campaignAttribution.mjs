import {CAMPAIGN_EXERCISES, getCampaignExercise} from '../generated/learning.mjs';

export const campaignPurchaseEvents = Object.freeze(Object.fromEntries(CAMPAIGN_EXERCISES.map(({id}) =>
    [id, `purchase_sentence_${id.replaceAll('-', '_')}`])));
export const campaignPurchaseEventName = id => getCampaignExercise(id) ? campaignPurchaseEvents[id] : null;
