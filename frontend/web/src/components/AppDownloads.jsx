import {useEffect, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import MobileSheet from './mobile/MobileSheet.jsx';
import {DeviceMobile} from './IonicIcons.jsx';
import {appStoreLinks, mobilePlatform} from '../services/appDownloads.js';
import './app-downloads.css';

function DownloadOptions() {
    const links = appStoreLinks();
    const platform = mobilePlatform(navigator.userAgent, navigator.maxTouchPoints);
    const [qr, setQr] = useState(null);
    useEffect(() => {
        if (!links.ios && !links.android) return;
        let active = true;
        import('qrcode').then(({default: QRCode}) => QRCode.toDataURL(new URL('/download', window.location.origin).href,
            {width: 176, margin: 2, color: {dark: '#1c1c1a', light: '#ffffff'}}))
            .then(value => {if (active) setQr(value);}).catch(() => {});
        return () => {active = false;};
    }, [links.ios, links.android]);
    const stores = platform === 'android' ? ['android', 'ios'] : ['ios', 'android'];
    return <div className="app-download-options">
        <p>Practise wherever you are.</p>
        <div className="app-download-stores">{stores.map(store => {
            const label = store === 'ios' ? 'App Store' : 'Google Play';
            const content = <><strong>{label}</strong><span>{links[store] ? store === 'ios' ? 'For iPhone and iPad' : 'For Android' : 'Coming soon'}</span></>;
            return links[store]
                ? <a key={store} href={links[store]} target="_blank" rel="noopener noreferrer" aria-label={`Download GoodLang from ${label}`}>{content}</a>
                : <button key={store} type="button" disabled aria-label={`${label} — Coming soon`}>{content}</button>;
        })}</div>
        {qr && <div className="app-download-qr"><img src={qr} width="176" height="176" alt="Scan to download GoodLang on your phone" /><p>Scan with your phone</p></div>}
    </div>;
}
export default function GetAppButton() {
    const [open, setOpen] = useState(false);
    if (window.__GOODLANG_NATIVE__?.isNativeApp) return null;
    return <>
        <button type="button" className="get-app-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <DeviceMobile size="control" aria-hidden="true" /><span>Get the app</span>
        </button>
        <MobileSheet open={open} title="GoodLang on your phone" className="app-download-sheet" backdropClassName="app-download-backdrop" onClose={() => setOpen(false)}><DownloadOptions /></MobileSheet>
    </>;
}
export function AppDownloadRoute() {
    const navigate = useNavigate();
    const links = appStoreLinks();
    const platform = mobilePlatform(navigator.userAgent, navigator.maxTouchPoints);
    const destination = platform && links[platform];
    useEffect(() => {if (destination) window.location.replace(destination);}, [destination]);
    return <MobileSheet open title="GoodLang on your phone" className="app-download-sheet" backdropClassName="app-download-backdrop" onClose={() => navigate('/trainer', {replace: true})}><DownloadOptions /></MobileSheet>;
}
