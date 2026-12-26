import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  FileText,
  FileSpreadsheet,
  Presentation,
  Image as ImageIcon,
  FileArchive,
  Link2,
  Video,
  FileCode2,
  File,
} from 'lucide-react';
import { getMaterialFormatMeta } from './materialUtils';

const ICON_BY_CATEGORY = {
  pdf: FileText,
  word: FileText,
  presentation: Presentation,
  spreadsheet: FileSpreadsheet,
  image: ImageIcon,
  text: FileCode2,
  archive: FileArchive,
  other: File,
};

function FileIcon({ file, mimeType, name, size = 22 }) {
  const meta = useMemo(
    () => getMaterialFormatMeta(file || { mimeType, name }),
    [file, mimeType, name]
  );

  const IconComponent =
    meta.category === 'link'
      ? meta.embedUrl
        ? Video
        : Link2
      : ICON_BY_CATEGORY[meta.category] || File;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: meta.color,
        backgroundColor: meta.softBg,
        borderRadius: 'inherit',
      }}
      aria-hidden="true"
    >
      <IconComponent size={size} strokeWidth={1.9} />
    </div>
  );
}

FileIcon.propTypes = {
  file: PropTypes.object,
  mimeType: PropTypes.string,
  name: PropTypes.string,
  size: PropTypes.number,
};

export default FileIcon;
