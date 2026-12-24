import frame1 from './PNG_0001.png';
import frame2 from './PNG_0002.png';
import frame3 from './PNG_0003.png';
import frame4 from './PNG_0004.png';
import frame5 from './PNG_0005.png';
import frame6 from './PNG_0006.png';
import frame7 from './PNG_0007.png';
import frame8 from './PNG_0008.png';
import frame9 from './PNG_0009.png';
import frame10 from './PNG_0010.png';
import frame11 from './PNG_0011.png';
import frame12 from './PNG_0012.png';
import frame13 from './PNG_0013.png';
import frame14 from './PNG_0014.png';
import frame15 from './PNG_0015.png';
import frame16 from './PNG_0016.png';
import frame17 from './PNG_0017.png';
import frame18 from './PNG_0018.png';
import frame19 from './PNG_0019.png';
import frame20 from './PNG_0020.png';
import frame21 from './PNG_0021.png';
import frame22 from './PNG_0022.png';
import frame23 from './PNG_0023.png';
import frame24 from './PNG_0024.png';
import frame25 from './PNG_0025.png';
import frame26 from './PNG_0026.png';
import frame27 from './PNG_0027.png';
import frame28 from './PNG_0028.png';
import frame29 from './PNG_0029.png';
import frame30 from './PNG_0030.png';
import frame31 from './PNG_0031.png';
import frame32 from './PNG_0032.png';
import frame33 from './PNG_0033.png';
import frame34 from './PNG_0034.png';
import frame35 from './PNG_0035.png';
import frame36 from './PNG_0036.png';
import frame37 from './PNG_0037.png';
import frame38 from './PNG_0038.png';
import frame39 from './PNG_0039.png';
import frame40 from './PNG_0040.png';
import frame41 from './PNG_0041.png';
import frame42 from './PNG_0042.png';
import frame43 from './PNG_0043.png';
import frame44 from './PNG_0044.png';
import frame45 from './PNG_0045.png';
import frame46 from './PNG_0046.png';
import frame47 from './PNG_0047.png';
import frame48 from './PNG_0048.png';
import frame49 from './PNG_0049.png';
import frame50 from './PNG_0050.png';
import frame51 from './PNG_0051.png';
import frame52 from './PNG_0052.png';
import frame53 from './PNG_0053.png';
import frame54 from './PNG_0054.png';
import frame55 from './PNG_0055.png';
import frame56 from './PNG_0056.png';
import frame57 from './PNG_0057.png';
import frame58 from './PNG_0058.png';
import frame59 from './PNG_0059.png';
import frame60 from './PNG_0060.png';
import frame61 from './PNG_0061.png';
import frame62 from './PNG_0062.png';
import frame63 from './PNG_0063.png';
import frame64 from './PNG_0064.png';
import frame65 from './PNG_0065.png';
import frame66 from './PNG_0066.png';
import frame67 from './PNG_0067.png';
import frame68 from './PNG_0068.png';
import frame69 from './PNG_0069.png';

export const frogFrames = [frame1, frame2, frame3, frame4, frame5, frame6, frame7, frame8, frame9, frame10, frame11, frame12, frame13, frame14, frame15, frame16, frame17, frame18, frame19, frame20, frame21, frame22, frame23, frame24, frame25, frame26, frame27, frame28, frame29, frame30, frame31, frame32, frame33, frame34, frame35, frame36, frame37, frame38, frame39, frame40, frame41, frame42, frame43, frame44, frame45, frame46, frame47, frame48, frame49, frame50, frame51, frame52, frame53, frame54, frame55, frame56, frame57, frame58, frame59, frame60, frame61, frame62, frame63, frame64, frame65, frame66, frame67, frame68, frame69];
export const frogAnimation = Object.freeze({fps: 22, width: 2215, height: 1146,
    sourceWidth: 1640, sourceHeight: 2360, imageLeft: 315, imageTop: -525});

// The original frames are sideways. These bounds rotate them upright and keep
// the complete tongue movement visible without the unused transparent margins.
export function frogFrameAt(elapsedMilliseconds) {
    return Math.floor(elapsedMilliseconds * frogAnimation.fps / 1000) % frogFrames.length;
}
