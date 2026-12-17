import {Link} from "react-router-dom";

export default function CatalogueEmptyState({icon: Icon, title, description, actionLabel, onAction, to, role}) {
    return <div className="grammar-empty" role={role}>
        {Icon && <Icon size="illustration" aria-hidden="true" />}
        <h2>{title}</h2>
        <p>{description}</p>
        {actionLabel && (to
            ? <Link className="grammar-practise-rule catalogue-empty-action" to={to}>{actionLabel}</Link>
            : <button className="grammar-practise-rule catalogue-empty-action" type="button" onClick={onAction}>{actionLabel}</button>)}
    </div>;
}
