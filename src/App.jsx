import React, { useState, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/esm/Page/TextLayer.css";
import "react-pdf/dist/esm/Page/AnnotationLayer.css";

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfjsWorker;
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// ---------- Inside App Component ----------
export default function App() {
  const [file, setFile] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [numPages, setNumPages] = useState(null);
  const [sections, setSections] = useState({});
  const [selectedInfo, setSelectedInfo] = useState(null);
  const [popupPos, setPopupPos] = useState(null);
  const [dataFormApi, setDataFormApi] = useState(null);

  function groupBySections(metadata) {
    let sections = {};
    let currentSection = "INTRODUCTION"; // default
    metadata.forEach((item) => {
      if (!item.text) return; // Rule 1: Large font → heading
      if (item.fontSize > 12) {
        currentSection = item.text;
        if (!sections[currentSection]) sections[currentSection] = [];
      } // Rule 2: ALL CAPS → heading
      else if (/^[A-Z\s]+$/.test(item.text) && item.text.length > 3) {
        currentSection = item.text;
        if (!sections[currentSection]) sections[currentSection] = [];
      } // Add to current section
      if (!sections[currentSection]) sections[currentSection] = [];
      sections[currentSection].push({ text: item.text, page: item.page });
    });
    return sections;
  }

  async function extractPDFMetadata(file) {
    const reader = new FileReader();
    return new Promise((resolve, reject) => {
      reader.onload = async function () {
        try {
          const typedarray = new Uint8Array(this.result);
          const loadingTask = pdfjsLib.getDocument({ data: typedarray });
          const pdf = await loadingTask.promise;
          let allContent = [];
          for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            textContent.items.forEach((item) => {
              let fontSize = 0;
              if (item.transform) {
                fontSize = Math.max(item.transform[0], item.transform[3]);
              }
              allContent.push({
                text: item.str.trim(),
                page: pageNum,
                fontName: item.fontName,
                fontSize,
                transform: item.transform,
              });
            });
          }
          resolve(allContent);
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }

  const handleFileUpload = async (e) => {
    const uploadedFile = e.target.files[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);

    if (uploadedFile.type === "application/pdf") {
      setFileType("pdf");
      const metadata = await extractPDFMetadata(uploadedFile);
      const grouped = groupBySections(metadata);
      setSections(grouped);
    } else {
      setFileType("other");
    }
  };

  // Detect text selection
  useEffect(() => {
    const handleMouseUp = () => {
      const selection = window.getSelection();
      const selectedText = selection.toString().trim();

      if (!selectedText || Object.keys(sections).length === 0) {
        setPopupPos(null);
        return;
      }

      let found = null;
      for (let [section, texts] of Object.entries(sections)) {
        for (let t of texts) {
          if (t.text.includes(selectedText)) {
            found = {
              text: selectedText,
              page: t.page,
              section,
            };
            break;
          }
        }
        if (found) break;
      }

      if (found) {
        setSelectedInfo(found);

        // Get bounding rect of selection
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        setPopupPos({
          top: rect.bottom + window.scrollY + 5, // below the selection
          left: rect.left + window.scrollX,
        });
      } else {
        setPopupPos(null);
      }
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, [sections]);

  // API call when user clicks send
  const sendToApi = async () => {
    if (!selectedInfo) return;

    try {
      const res = await fetch("/api/saveSelection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedInfo),
      });
      const data = await res.json();
      console.log("✅ API Response:", data);
      setDataFormApi(data);
      alert("Text sent to API!");
    } catch (err) {
      console.error("❌ Error sending text:", err);
    }
  };

  return (
    <div className="flex h-screen bg-gray-100 relative">
      {/* PDF Viewer */}
      <div className="w-2/3 p-4 border-r overflow-auto bg-white relative">
        {/* Left - PDF Viewer */}
        <div className="w-2/3 p-4 border-r overflow-auto bg-white">
          <div className="mb-4">
            <input
              type="file"
              accept=".pdf"
              onChange={handleFileUpload}
              className="block w-full text-sm text-gray-700 
              file:mr-4 file:py-2 file:px-4 
              file:rounded-md file:border-0 
              file:text-sm file:font-medium 
              file:bg-blue-600 file:text-white 
              hover:file:bg-blue-700 cursor-pointer"
            />
          </div>

          {file && fileType === "pdf" && (
            <Document
              file={file}
              onLoadSuccess={({ numPages }) => setNumPages(numPages)}
              className="space-y-6"
            >
              {Array.from(new Array(numPages), (el, index) => (
                <div
                  key={`page_${index + 1}`}
                  className="border shadow rounded-lg overflow-hidden"
                >
                  <Page pageNumber={index + 1} width={600} />
                </div>
              ))}
            </Document>
          )}
        </div>

        {/* Floating Send Button */}
        {popupPos && selectedInfo && (
          <button
            onClick={sendToApi}
            className="absolute bg-blue-600 text-white px-3 py-1 rounded shadow-md hover:bg-blue-700 transition"
            style={{
              top: popupPos.top,
              left: popupPos.left,
              zIndex: 50,
            }}
          >
            📤 Send
          </button>
        )}
      </div>

      {/* Right Panel (unchanged) */}
      <div className="w-1/3 p-6 bg-gray-50 overflow-y-auto">
        <h2 className="text-2xl font-bold mb-6 text-gray-800">
          Section-wise JSON
        </h2>

        {(selectedInfo && dataFormApi !== null) && (
          <div className="bg-white shadow p-4 rounded-lg border">
            <h3 className="text-lg font-semibold text-gray-800 mb-2">
              Selected Text Info
            </h3>
            <p>
              <span className="font-bold">Text:</span>{" "}
              <span className="text-blue-600">"{selectedInfo.text}"</span>
            </p>
            <p>
              <span className="font-bold">Page:</span> {selectedInfo.page}
            </p>
            <p>
              <span className="font-bold">Section:</span> {selectedInfo.section}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
