import {useId, useState} from 'react';
import {SUBSCRIPTION_PLANS, DEFAULT_SUBSCRIPTION_PLAN} from '../../../../resources/subscriptionPlans.mjs';
import './subscription-plans.css';

export default function SubscriptionPlans({heading = 'Choose your plan'}) {
    const name = useId();
    const [selected, setSelected] = useState(DEFAULT_SUBSCRIPTION_PLAN);
    return <section className="gl-subscription-plans">
        <fieldset>
            <legend>{heading}</legend>
            <div className="gl-subscription-plan-options">{SUBSCRIPTION_PLANS.map(plan => <label key={plan.id} className={`gl-subscription-plan${selected === plan.id ? ' is-selected' : ''}`}>
                <input type="radio" name={name} value={plan.id} checked={selected === plan.id} onChange={() => setSelected(plan.id)} />
                <span className="gl-subscription-plan-copy"><span className="gl-subscription-plan-heading"><strong>{plan.label}</strong>{plan.badge && <small>{plan.badge}</small>}</span>
                    <span className="gl-subscription-plan-price"><b>{plan.price}</b><span>/ {plan.period}</span></span>
                    <span className="gl-subscription-plan-billing">{plan.billing}</span>
                </span>
            </label>)}</div>
        </fieldset>
        <p className="gl-subscription-plans-notice">Prices in USD. New plans are coming soon.</p>
    </section>;
}
