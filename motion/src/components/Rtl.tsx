import React from 'react';
// Every text container goes through this: dir="rtl" lang="ar".
export const Rtl: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({children, style, ...rest}) => (
  <div dir="rtl" lang="ar" style={{unicodeBidi: 'isolate', ...style}} {...rest}>{children}</div>
);
