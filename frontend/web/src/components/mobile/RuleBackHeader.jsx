import {Link} from 'react-router-dom';
import {CaretLeft} from '../IonicIcons.jsx';
import GetAppButton from '../AppDownloads.jsx';
import './rule-back-header.css';

export default function RuleBackHeader({label, to, accessibilityLabel}) {
    return <nav className="gl-rule-back-header" aria-label="Rule navigation">
        <Link className="gl-rule-back-control" to={to} aria-label={accessibilityLabel}>
            <CaretLeft size={22} aria-hidden="true" /><span>{label}</span>
        </Link>
        <GetAppButton />
    </nav>;
}
