import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import FileUploadZone from './FileUploadZone';

jest.mock('../../../services/courseService', () => ({
  courseService: {
    uploadMaterial: jest.fn(),
    createExternalMaterial: jest.fn(),
  },
}));

const renderZone = (props = {}) =>
  render(
    <FileUploadZone courseId={1} onUploadSuccess={jest.fn()} onCancel={jest.fn()} {...props} />
  );

describe('FileUploadZone', () => {
  it('rechaza un archivo de tipo no permitido', () => {
    const { container } = renderZone();
    const input = container.querySelector('#fileInput');
    const file = new File(['x'], 'virus.exe', { type: 'application/x-msdownload' });

    fireEvent.change(input, { target: { files: [file] } });

    expect(screen.getByText('Formato no permitido.')).toBeInTheDocument();
  });

  it('rechaza un archivo vacío (0 bytes)', () => {
    const { container } = renderZone();
    const input = container.querySelector('#fileInput');
    const emptyFile = new File([], 'vacio.pdf', { type: 'application/pdf' });

    fireEvent.change(input, { target: { files: [emptyFile] } });

    expect(screen.getByText('El archivo seleccionado está vacío (0 bytes).')).toBeInTheDocument();
  });

  it('rechaza un archivo que supera el tamaño máximo de su formato', () => {
    const { container } = renderZone();
    const input = container.querySelector('#fileInput');
    // Para imagen PNG el límite diferenciado es 10 MB
    const bigImage = new File([new ArrayBuffer(11 * 1024 * 1024)], 'pizarra.png', {
      type: 'image/png',
    });

    fireEvent.change(input, { target: { files: [bigImage] } });

    expect(
      screen.getByText('El archivo excede los 10MB permitidos para PNG.')
    ).toBeInTheDocument();
  });

  it('acepta un archivo soltado mediante drag & drop', () => {
    renderZone();
    const dropZone = screen.getByText('Seleccionar archivo').closest('div');
    const file = new File(['pdf-content'], 'libro.pdf', { type: 'application/pdf' });

    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });

    expect(screen.getByText('libro.pdf')).toBeInTheDocument();
  });
});
