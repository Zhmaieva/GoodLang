import './price-skeleton.css';

export default function PriceSkeleton() {
    return <span className="gl-price-skeleton" role="status" aria-label="Loading price">
        <span aria-hidden="true" />
    </span>;
}
